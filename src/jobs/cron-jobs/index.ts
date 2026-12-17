import { sweepWalletFundings } from "./sweepWalletFundings";
import { sweepPayouts } from "./sweepPayouts";
import { purgeSessions } from "./purgeSessions";
import { sweepDiditWebhooks } from "./sweepDiditWebhooks";
import { ScheduledJob } from "./types_jobs";

export type { ScheduledJob };

/** Scheduled jobs; triggered by a separate scheduler service (TODO). */
export const scheduledJobs: ScheduledJob[] = [
  { name: "sweepWalletFundings", schedule: "*/5 * * * *", job: sweepWalletFundings },
  { name: "sweepPayouts", schedule: "*/5 * * * *", job: sweepPayouts },
  { name: "purgeSessions", schedule: "0 3 * * *", job: purgeSessions },
  { name: "sweepDiditWebhooks", schedule: "*/5 * * * *", job: sweepDiditWebhooks },
];
