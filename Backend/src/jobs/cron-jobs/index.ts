import { relayOutbox } from "./relayOutbox";
import { sweepDispatch } from "./sweepDispatch";
import { expireOrders } from "./expireOrders";
import { sweepOrderPayments } from "./sweepOrderPayments";
import { sweepWalletFundings } from "./sweepWalletFundings";
import { sweepDisbursements } from "./sweepDisbursements";
import { purgeSessions } from "./purgeSessions";
import { ScheduledJob } from "./types_jobs";

export type { ScheduledJob };

/** Scheduled jobs; triggered by a separate scheduler service (TODO). */
export const scheduledJobs: ScheduledJob[] = [
  { name: "relayOutbox", schedule: "* * * * *", job: relayOutbox },
  { name: "sweepDispatch", schedule: "* * * * *", job: sweepDispatch },
  { name: "expireOrders", schedule: "*/15 * * * *", job: expireOrders },
  { name: "sweepOrderPayments", schedule: "*/5 * * * *", job: sweepOrderPayments },
  { name: "sweepWalletFundings", schedule: "*/5 * * * *", job: sweepWalletFundings },
  { name: "sweepDisbursements", schedule: "*/5 * * * *", job: sweepDisbursements },
  { name: "purgeSessions", schedule: "0 3 * * *", job: purgeSessions },
];
