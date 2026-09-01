import { Currency } from "utils/types";

export enum WalletType {
  CUSTOMER = "CUSTOMER",
  RIDER = "RIDER_EARNINGS",
  COOK = "COOK_EARNING",
  // system-owned wallets — one row per type per currency (see WalletEntity.getOrCreateSystemWallet)
  BASE = "BASE",
  REVENUE = "REVENUE",
  ESCROW = "ESCROW",
}

/** Synthetic userId for a system-owned wallet, e.g. BASE_NGN, REVENUE_NGN, ESCROW_NGN. */
export function getSystemWalletUserId(
  type: WalletType,
  currency: Currency,
): string {
  return `${type}_${currency}`;
}

