export enum DisbursementStatus {
  PENDING = "PENDING",
  SENT_FOR_PAYOUT = "SENT_FOR_PAYOUT",
  SETTLED = "SETTLED",
  FAILED = "FAILED",
  REVERSED = "REVERSED",
}

export enum DisbursementEvent {
  API_ACCEPTED = "api_accepted",
  API_REJECTED = "api_rejected",
  API_UNKNOWN = "api_unknown",
  SUCCESS = "success",
  FAILED = "failed",
  REVERSED = "reversed",
  // not a Paystack event: our own follow-up after FAILED once the undo-hold
  // entries are posted
  ENTRY_POSTED = "entry_posted",
}
