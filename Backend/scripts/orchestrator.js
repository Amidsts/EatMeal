// @ts-check//
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync, spawn, spawnSync } = require("child_process"); //
const os = require("os")

const SCRIPT_PATH = __filename;
const SCRIPT_DIR = __dirname;
const BACKEND_DIR = path.dirname(SCRIPT_DIR);
const REPO_ROOT = git([
  "-C",
  BACKEND_DIR,
  "rev-parse",
  "--show-toplevel",
]).trim();

const env = (name, fallback) => process.env[name] || fallback;

const ISSUES_DIR = env("ISSUES_DIR", path.join(BACKEND_DIR, "issues"));
const STATE_DIR = env("STATE_DIR", path.join(ISSUES_DIR, ".state"));
const LOG_DIR = env("LOG_DIR", path.join(STATE_DIR, "logs"));
const WORKTREE_ROOT = env("WORKTREE_ROOT", path.dirname(REPO_ROOT));
const MAX_AGENTS = Number(env("MAX_AGENTS", "3"));
const BASE_REF = env("BASE_REF", "HEAD");
const AGENT_CMD = env("AGENT_CMD", "claude");
const AGENT_FLAGS = env("AGENT_FLAGS", "--permission-mode acceptEdits");
const RETRY_FAILED = env("RETRY_FAILED", "0");

const LOCK_FILE = path.join(STATE_DIR, ".lock.js");

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function log(message) {
  const time = new Date().toTimeString().slice(0, 8);
  console.log(`[${time}] ${message}`);
}

// Tickets are referenced by their issue file name, e.g. "003-cook-cancel-refund.md".
function ticketPath(filename) {
  return path.join(ISSUES_DIR, filename);
}

function ticketExists(filename) {
  return fs.existsSync(ticketPath(filename)) && fs.statSync(ticketPath(filename)).isFile();
}

function listTickets() {
  if (!fs.existsSync(ISSUES_DIR)) return [];

  return fs
    .readdirSync(ISSUES_DIR)
    .filter((filename) => filename.endsWith(".md"))
    .filter((filename) => fs.statSync(path.join(ISSUES_DIR, filename)).isFile())
    .sort();
}

function getTicketType(filename) {
  const match = fs
    .readFileSync(path.join(ISSUES_DIR, filename), "utf8")
    .match(/\b(AFK|HITL)\b/);
    
  return match && match[1] === "AFK" ? "AFK" : "HITL";
}

function getTicketBlockers(filename) {
  const line = fs
    .readFileSync(path.join(ISSUES_DIR, filename), "utf8")
    .match(/^.*Blocked by.*$/m);

  if (!line) return [];

  return line[0]
    .split(/[\s,`]+/)
    .filter((word) => word.endsWith(".md"));
}

function readTicketStateLines(filename) {
  const file = path.join(STATE_DIR, filename);

  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
}

function getTicketStatus(filename, key = "status") {
  const lines = readTicketStateLines(filename);

  if (lines === null) return key === "status" ? "todo" : "";

  const matches = lines.filter((line) => line.startsWith(`${key}=`));
  if (matches.length === 0) return "";

  return matches[matches.length - 1].slice(key.length + 1);
}

function updateTicketStatus(filename, values) {
  let lines = readTicketStateLines(filename) || [];
  const pairs = [...Object.entries(values), ["updated_at", new Date()]];

  for (const [key, value] of pairs) {
    lines = lines.filter((line) => !line.startsWith(`${key}=`));
    lines.push(`${key}=${value}`);
  }

  const tmp = path.join(STATE_DIR, `.tmp.${process.pid}.${Date.now()}`);

  fs.writeFileSync(tmp, lines.join("\n") + "\n");
  fs.renameSync(tmp, path.join(STATE_DIR, filename));
}

function pidAlive(pid) {
  if (!pid) return false;
  try {
    // Signal 0 sends nothing; it only checks that the process exists.
    process.kill(Number(pid), 0);
    return true;
  } catch (err) {
    // EPERM: process exists but is owned by another user.
    return err.code === "EPERM";
  }
}

function failIfAgentDied(filename) {
  if (getTicketStatus(filename) !== "in_progress") return;
  if (pidAlive(getTicketStatus(filename, "pid"))) return;

  updateTicketStatus(filename, {
    status: "failed",
    error: "agent process exited without reporting",
  });
}

function isInProgress(filename) {
  failIfAgentDied(filename);
  return getTicketStatus(filename) === "in_progress";
}

function isPickableStatus(status) {
  if (status === "todo") return true;
  return status === "failed" && RETRY_FAILED === "1";
}

function getTicketsToProcess() {
  const tickets = [];

  for (const filename of listTickets()) {
    if (!isPickableStatus(getTicketStatus(filename))) continue;
    if (getTicketType(filename) !== "AFK") {
      log(
        `${filename} is HITL, needs a human (mark with: ${process.argv[1]} done ${filename})`,
      );
      continue;
    }
    tickets.push(filename);
  }

  return tickets;
}

/**
 * True when every ticket listed in "Blocked by" is done; logs the blocker that isn't.
 * @param {string} filename issue file name, e.g. "004-idempotent-race-safe-cancel.md"
 */
function dependenciesSatisfied(filename) {
  for (const blocker of getTicketBlockers(filename)) {
    const blockerStatus = getTicketStatus(blocker);

    if (blockerStatus !== "done") {
      log(`${filename} blocked by ${blocker} (${blockerStatus})`);
      return false;
    }
  }
  return true;
}

function countRunningAgents() {
  return listTickets().filter((filename) => isInProgress(filename)).length;
}

function hasFreeAgentSlot() {
  const running = countRunningAgents();
  if (running >= MAX_AGENTS) {
    log(`${running}/${MAX_AGENTS} agents running, no capacity`);
    return false;
  }
  return true;
}

function setTicketInProgress(filename) {
  updateTicketStatus(filename, { status: "in_progress", error: "" });
  log(`${filename} in progress`);
}

function branchExists(branch) {
  const result = spawnSync("git", [
    "-C",
    REPO_ROOT,
    "show-ref",
    "--verify",
    "--quiet",
    `refs/heads/${branch}`,
  ]);
  return result.status === 0;
}

function addWorktree(args) {
  const result = spawnSync(
    "git",
    ["-C", REPO_ROOT, "worktree", "add", ...args],
    { encoding: "utf8" },
  );

  if (result.status !== 0) {
    throw new Error(
      `${result.stdout || ""}${result.stderr || ""}`.trim() ||
        "git worktree add failed",
    );
  }
}

function createWorktree(filename) {
  const slug = path.basename(filename, ".md");
  const branch = slug;
  const worktree = path.join(WORKTREE_ROOT, slug);
  
  fs.mkdirSync(WORKTREE_ROOT, { recursive: true });

  if (fs.existsSync(worktree) && fs.statSync(worktree).isDirectory()) {
    log(`${filename} reusing worktree ${worktree}`);
  } 
  else if (branchExists(branch)) {
    addWorktree([worktree, branch]);
  } 
  else {
    addWorktree(["-b", branch, worktree, BASE_REF]);
  }

  updateTicketStatus(filename, { worktree, branch });
  return worktree;
}

function agentPrompt(filename, worktree) {
  const file = ticketPath(filename);
  
  return `You are implementing one ticket in the EatMeal monorepo. Work only inside this git worktree: ${worktree}
Follow CLAUDE.md. Scope is the Backend/ folder.

Ticket file: ${file}
Parent spec: ${path.join(BACKEND_DIR, "spec-document", "refund.md")}

Ticket contents:
---
${fs.readFileSync(file, "utf8").replace(/\n+$/, "")}
---

Rules:
- Implement exactly this ticket; do not touch work owned by other tickets.
- leave your changes unCommit on the current branch with a clear message. Do not push, merge, or open a PR.
- If blocked on a decision, stop and explain in your final message instead of guessing.
- This run is unattended: no one can grant tool-call approvals, so never ask for one. If a command or tool call would require approval (e.g. anything outside the Backend/ worktree, or a Bash command not already allowed), do NOT run it and do NOT ask for permission in your reply. Instead, log a line stating exactly which command you skipped and why, then continue the rest of the ticket without it.`;
}

function agentExitCode(result) {
  if (result.error) return 127;
  if (result.signal)
    return 128 + (os.constants.signals[result.signal] || 0);
  return result.status;
}

function runAgentAndReport(filename, worktree, logfile) {
  const [command, ...flags] = `${AGENT_CMD} ${AGENT_FLAGS}`
    .split(/\s+/)
    .filter(Boolean);

  const logFd = fs.openSync(logfile, "w");
  const result = spawnSync(
    command,
    [...flags, "-p", agentPrompt(filename, worktree)],
    {
      cwd: worktree,
      stdio: ["ignore", logFd, logFd],
    },
  );

  fs.closeSync(logFd);
  const exitCode = agentExitCode(result);

  if (exitCode === 0) {
    updateTicketStatus(filename, { status: "review", exit_code: 0 });
  } else {
    updateTicketStatus(filename, {
      status: "failed",
      exit_code: exitCode,
      error: `agent exited ${exitCode}, see ${logfile}`,
    });
  }
}

function launchCodingAgent(filename, worktree) {
  // e.g. 20261025-140307, so each retry gets its own log
  const timestamp = new Date()
    .toISOString()
    .slice(0, 19)
    .replace(/[-:]/g, "")
    .replace("T", "-");

  const logfile = path.join(
    LOG_DIR,
    `${path.basename(filename, ".md")}-${timestamp}.log`,
  );

  const child = spawn(
    process.execPath,
    [SCRIPT_PATH, "__agent", filename, worktree, logfile],
    {
      detached: true,
      stdio: "ignore",
    },
  );

  child.unref();
  updateTicketStatus(filename, { pid: child.pid, log: logfile });
  log(
    `${filename} launched agent (pid ${child.pid}) in ${worktree}, log: ${logfile}`,
  );
}

function recordFailure(filename, error) {
  updateTicketStatus(filename, { status: "failed", error });
  log(`${filename} failed: ${error}`);
}

async function startTicket(filename) {
  setTicketInProgress(filename);
  const worktree = createWorktree(filename);
  launchCodingAgent(filename, worktree);
}

async function integrateTicket(filename) {
  try {
    await startTicket(filename);
  } catch (err) {
    recordFailure(filename, String(err.message || err).replace(/\n/g, " "));
  }
}

async function processBacklog() {
  const tickets = getTicketsToProcess();
  if (tickets.length === 0) {
    log("no ready tickets");
    return;
  }

  for (const filename of tickets) {
    if (!dependenciesSatisfied(filename)) continue;
    if (isInProgress(filename)) continue;
    if (!hasFreeAgentSlot()) break;

    await integrateTicket(filename);
  }
}

function showStatus() {
  const tickets = listTickets();
  const nameWidth = Math.max(6, ...tickets.map((filename) => filename.length));

  const row = (...cols) =>
    console.log(
      cols
        .slice(0, 3)
        .map((col, i) => String(col).padEnd([nameWidth, 5, 12][i]))
        .join(" ") + ` ${cols[3]}`,
    );

  row("TICKET", "TYPE", "STATUS", "BLOCKED_BY");
  for (const filename of tickets) {
    failIfAgentDied(filename);
    row(
      filename,
      getTicketType(filename),
      getTicketStatus(filename),
      getTicketBlockers(filename).join(","),
    );
  }
}

function setStatus(filename, status) {
  if (!ticketExists(filename)) {
    log(`no ticket ${filename} in ${ISSUES_DIR}`);
    process.exit(1);
  }

  updateTicketStatus(filename, { status });
  log(`${filename} -> ${status}`);
}

function acquireRunLock() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(LOCK_FILE, "wx");
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);

      process.on("exit", () => fs.rmSync(LOCK_FILE, { force: true }));
      return true;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      const holder = fs.readFileSync(LOCK_FILE, "utf8").trim();

      if (pidAlive(holder)) return false;
      fs.rmSync(LOCK_FILE, { force: true });
    }
  }
  return false;
}

function usage() {
  console.log(`Usage: ${path.basename(SCRIPT_PATH)} [command]

  run              process the backlog once (default)
  status           show tickets and their state
  done <ticket>    mark a ticket done (unblocks dependents)
  review <ticket>  mark a ticket ready for review
  reset <ticket>   put a ticket back to todo

<ticket> is the issue file name, e.g. 003-cook-cancel-refund.md (a path to it also works).

Env: MAX_AGENTS=${MAX_AGENTS}  BASE_REF=${BASE_REF}  AGENT_CMD=${AGENT_CMD}
     AGENT_FLAGS="${AGENT_FLAGS}"  RETRY_FAILED=${RETRY_FAILED}  WORKTREE_ROOT=${WORKTREE_ROOT}`);
}

function requireTicket(arg) {
  if (!arg) {
    log("ticket file name required");
    process.exit(1);
  }
  return path.basename(arg);
}

async function main(argv) {
  const [command = "run", arg] = argv;
  fs.mkdirSync(LOG_DIR, { recursive: true });
  fs.mkdirSync(STATE_DIR, { recursive: true });

  switch (command) {
    case "run":
      if (!acquireRunLock()) {
        log("another orchestrator run is active");
        process.exit(1);
      }
      await processBacklog();
      break;

    case "status":
      showStatus();
      break;

    case "done":
    case "review":
      setStatus(requireTicket(arg), command);
      break;

    case "reset":
      setStatus(requireTicket(arg), "todo");
      break;

    case "__agent":
      runAgentAndReport(...argv.slice(1, 4));
      break;

    case "-h":
    case "--help":
    case "help":
      usage();
      break;

    default:
      usage();
      process.exit(1);
  }
}

main(process.argv.slice(2)).catch((err) => {
  log(err.message || String(err));
  process.exit(1);
});
