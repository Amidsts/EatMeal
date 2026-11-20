export enum PendingFundStatus {
  PENDING = "pending",
  RESOLVED = "resolved",
  VOIDED = "voided",
}

export enum PendingFundReferenceType {
  ORDER = "order",
  WALLET_FUNDING = "wallet_funding",
}

export enum PendingFundParkReason {
  NO_MATCH = "no_match",
  MAX_BALANCE = "max_balance",
}
