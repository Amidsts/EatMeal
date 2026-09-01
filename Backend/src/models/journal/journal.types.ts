export enum EventType {
  WALLET_FUNDING = "WALLET_FUNDING",
  PAYMENT = "PAYMENT", //transaction for order
  REFUND = "REFUND",
  DISBURSEMENT = "DISBURSEMENT", //payout to cook, rider, and platform revenue wallet
  WITHDRAWAL = "WITHDRAWAL", //payout to external bank account //cook, rider and platform revenue wallet
}
