export enum PendingFundStatus {
  PENDING = "PENDING",
  RELEASED = "RELEASED",
  CANCELED = "CANCELED",
}

export enum PendingFundReferenceType {
  ORDER = "ORDER",
  PAYOUT = "PAYOUT",
  WALLET_FUNDING = "WALLET_FUNDING",
}

export enum PendingFundParkReason {
  NO_MATCH = "NO_MATCH",
  MAX_BALANCE = "MAX_BALANCE",
}
