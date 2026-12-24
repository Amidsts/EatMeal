import { processStaleWalletFundings } from "./processStaleWalletFundings";
import { processStalePayouts } from "./processStalePayouts";
import { purgeSessions } from "./purgeSessions";
import { processStaleDiditWebhooks } from "./processStaleDiditWebhooks";
import { ScheduledJob } from "./types_jobs";

export type { ScheduledJob };

/** Scheduled jobs; triggered by a separate scheduler service (TODO). */
export const scheduledJobs: ScheduledJob[] = [
  { name: "processStaleWalletFundings", schedule: "*/5 * * * *", job: processStaleWalletFundings },
  { name: "processStalePayouts", schedule: "*/5 * * * *", job: processStalePayouts },
  { name: "purgeSessions", schedule: "0 3 * * *", job: purgeSessions },
  { name: "processStaleDiditWebhooks", schedule: "*/5 * * * *", job: processStaleDiditWebhooks },
];
