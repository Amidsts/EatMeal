export enum ReferenceType {
  WALLET_FUNDING = "WALLET_FUNDING",
  PENDING_FUND = "PENDING_FUND",
  PAYOUT = "PAYOUT",
}

export function getBaseUserId(currency: string): string {
  return `base_${currency.toLowerCase()}`;
}
