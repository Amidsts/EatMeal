import { processStalePaystackWebhookEvents } from "./processStalePaystackWebhookEvents";
import { purgeSessions } from "./purgeSessions";
import { processStaleDiditWebhooks } from "./processStaleDiditWebhooks";
import { ScheduledJob } from "./types_jobs";

export type { ScheduledJob };

/** Scheduled jobs; triggered by a separate scheduler service (TODO). */
export const scheduledJobs: ScheduledJob[] = [
  { name: "processStalePaystackWebhookEvents", schedule: "0 * * * *", job: processStalePaystackWebhookEvents },
  { name: "purgeSessions", schedule: "0 3 * * *", job: purgeSessions },
  { name: "processStaleDiditWebhooks", schedule: "*/5 * * * *", job: processStaleDiditWebhooks },
];
