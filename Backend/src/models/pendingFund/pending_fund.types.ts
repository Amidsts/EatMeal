export enum PendingFundStatus {
  PENDING = "PENDING",
  RESOLVED = "RESOLVED",
  VOIDED = "VOIDED",
  REVERSED = "REVERSED"
}

export enum PendingFundReferenceType {
  ORDER = "ORDER",
  WALLET_FUNDING = "WALLET_FUNDING",
}

export enum PendingFundParkReason {
  NO_MATCH = "NO_MATCH",
  MAX_BALANCE = "MAX_BALANCE",
}
