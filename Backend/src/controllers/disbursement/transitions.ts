import {
  DisbursementEvent,
  DisbursementStatus,
} from "models/disbursement/disbursement.types";

// Pure: no DB. Every disbursement status change goes through nextStatus.
const table: Record<
  DisbursementStatus,
  Partial<Record<DisbursementEvent, DisbursementStatus>>
> = {
  // api_unknown (timeout/5xx) lands with api_accepted: Paystack MAY have
  // created the transfer, so it is never treated as a rejection. Only a
  // certain 4xx goes straight to REVERSED.
  [DisbursementStatus.PENDING]: {
    [DisbursementEvent.API_ACCEPTED]: DisbursementStatus.SENT_FOR_PAYOUT,
    [DisbursementEvent.API_UNKNOWN]: DisbursementStatus.SENT_FOR_PAYOUT,
    [DisbursementEvent.API_REJECTED]: DisbursementStatus.REVERSED,
  },
  [DisbursementStatus.SENT_FOR_PAYOUT]: {
    [DisbursementEvent.SUCCESS]: DisbursementStatus.SETTLED,
    [DisbursementEvent.FAILED]: DisbursementStatus.FAILED,
  },
  [DisbursementStatus.SETTLED]: {
    [DisbursementEvent.REVERSED]: DisbursementStatus.REVERSED,
  },
  // entry_posted is our own follow-up once the undo-hold entries exist, kept
  // separate so a crash in between leaves a durable FAILED for the sweeper.
  [DisbursementStatus.FAILED]: {
    [DisbursementEvent.ENTRY_POSTED]: DisbursementStatus.REVERSED,
  },
  [DisbursementStatus.REVERSED]: {},
};

/** null = illegal, replayed or out-of-order event: ignore, never throw. */
export const nextStatus = (
  from: DisbursementStatus,
  event: DisbursementEvent,
): DisbursementStatus | null => table[from]?.[event] ?? null;
