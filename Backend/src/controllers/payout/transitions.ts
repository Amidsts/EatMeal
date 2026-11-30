import { PayoutEvent, PayoutStatus } from "models/payout/payout.types";

// Pure: no DB. Every payout status change goes through nextStatus.
const table: Record<
  PayoutStatus,
  Partial<Record<PayoutEvent, PayoutStatus>>
> = {
  // api_unknown (timeout/5xx) lands with api_accepted: Paystack MAY have
  // created the transfer, so it is never treated as a rejection. Only a
  // certain 4xx goes straight to REVERSED.
  [PayoutStatus.PENDING]: {
    [PayoutEvent.API_ACCEPTED]: PayoutStatus.SENT_FOR_PAYOUT,
    [PayoutEvent.API_UNKNOWN]: PayoutStatus.SENT_FOR_PAYOUT,
    [PayoutEvent.API_REJECTED]: PayoutStatus.REVERSED,
  },
  [PayoutStatus.SENT_FOR_PAYOUT]: {
    [PayoutEvent.SUCCESS]: PayoutStatus.SETTLED,
    [PayoutEvent.FAILED]: PayoutStatus.FAILED,
  },
  [PayoutStatus.SETTLED]: {
    [PayoutEvent.REVERSED]: PayoutStatus.REVERSED,
  },
  // entry_posted is our own follow-up once the undo-hold entries exist, kept
  // separate so a crash in between leaves a durable FAILED for the sweeper.
  [PayoutStatus.FAILED]: {
    [PayoutEvent.ENTRY_POSTED]: PayoutStatus.REVERSED,
  },
  [PayoutStatus.REVERSED]: {},
};

/** null = illegal, replayed or out-of-order event: ignore, never throw. */
export const nextStatus = (
  from: PayoutStatus,
  event: PayoutEvent,
): PayoutStatus | null => table[from]?.[event] ?? null;
