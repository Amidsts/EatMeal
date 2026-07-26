const STORAGE_KEY = "eatmeal_pending_cart";

export type PendingQuantities = Record<string, number>;
/**
 * load pending cartItems from local storage
 * @returns 
 */
export function loadPendingCart(): PendingQuantities {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Save pending items to local storage
 * @param pendingItems 
 */
export function savePendingCart(pendingItems: PendingQuantities): void {
  try {
    if (Object.keys(pendingItems).length === 0) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pendingItems));
  } catch {
    // best-effort: localStorage may be unavailable (private mode, quota, etc.)
  }
}

/**
 * clear pending cart items from local stoarge
 */
export function clearPendingCart(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // best-effort
  }
}
