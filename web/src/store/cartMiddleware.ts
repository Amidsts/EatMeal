import type { Middleware } from "@reduxjs/toolkit";
import { cartApi } from "./api/cartApi";
import { markSynced } from "./cartSlice";
import { useMockData, BASE_URL } from "@/lib/config";
import { savePendingCart, clearPendingCart } from "@/lib/cartStorage";
import type { RootState, AppDispatch, AppStore } from "./index";

const SYNC_DELAY_MS = 5000;

const CART_ACTION_TYPES = new Set([
  "cart/addItem",
  "cart/setQuantity",
  "cart/removeItem",
  "cart/clearCart",
]);
// Decisive actions sync immediately instead of waiting out the debounce window.
const IMMEDIATE_ACTION_TYPES = new Set(["cart/clearCart"]);

let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * Debounces cart quantity changes into a single batched PATCH /cart/update:
 * every +/-/add/remove resets the 500ms timer, the request only fires once the
 * user stops interacting, and pending quantities are mirrored to localStorage
 * so an interrupted debounce window survives a refresh.
 */
export const cartSyncMiddleware: Middleware =
  (storeApi) => (next) => (action) => {
    const result = next(action); //trigger the reducer

    //everything below run after the reducer is triggered
    const actionType = (action as { type: string }).type;
    if (useMockData || !CART_ACTION_TYPES.has(actionType)) return result;

    const dispatch = storeApi.dispatch as AppDispatch;
    const state = () => storeApi.getState() as RootState;

    savePendingCart(state().cart.pendingItems);

    const flush = () => {
      timer = null;
      const pendingItems = state().cart.pendingItems;
      const mealIds = Object.keys(pendingItems);
      if (!mealIds.length) return;

      const items = mealIds.map((mealId) => ({
        mealId,
        quantity: pendingItems[mealId],
      }));

      dispatch(cartApi.endpoints.updateCartItems.initiate({ items }))
        .unwrap()
        .then(() => {
          dispatch(markSynced(mealIds)); //delete pending items from redux store
          savePendingCart(state().cart.pendingItems);
        })
        .catch(() => {
          // leave the pending entries in place — they retry on the next debounced flush
        });
    };

    if (timer) clearTimeout(timer);

    if (IMMEDIATE_ACTION_TYPES.has(actionType)) {
      flush();
    } else {
      timer = setTimeout(flush, SYNC_DELAY_MS);
    }

    return result;
  };

/**
 * Force-flushes any pending debounced cart changes if the tab is closed/hidden
 * before the debounce window elapses. Uses `fetch` with `keepalive` (rather than
 * `sendBeacon`) so the Authorization header still goes out.
 */
export function initCartUnloadFlush(store: AppStore) {
  if (useMockData) return;

  const flushAllPendingItems = () => {
    const state = store.getState();
    const pending = state.cart.pendingItems;
    const mealIds = Object.keys(pending);
    if (!mealIds.length) return;

    if (timer) {
      clearTimeout(timer);
      timer = null;
    }

    const items = mealIds.map((mealId) => ({
      mealId,
      quantity: pending[mealId],
    }));
    const token = state.auth.accessToken;

    fetch(`${BASE_URL}/cart/update`, {
      method: "PATCH",
      keepalive: true,
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ items }),
    }).catch(() => {
      // best-effort: the page is unloading, nothing to recover here
    });

    clearPendingCart();
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === "hidden") flushAllPendingItems();
  };

  window.addEventListener("pagehide", flushAllPendingItems); // page unload or reload
  document.addEventListener("visibilitychange", handleVisibilityChange); // tab change, minimize window
}
