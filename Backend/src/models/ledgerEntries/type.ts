export enum ReferenceType {
  WALLET_FUNDING = "WALLET_FUNDING",
  PENDING_FUND = "PENDING_FUND",
  DISBURSEMENT = "DISBURSEMENT",
}

// Seeded SYSTEM user: counterparty on every entry that doesn't touch a real
// customer/cook/rider balance. Allowed to go negative (base_% trigger rule).
export const BASE_NGN_USER_ID = "base_ngn";
