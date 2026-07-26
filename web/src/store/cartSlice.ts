import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { MealType } from "@/mock/types";
import { loadPendingCart } from "@/lib/cartStorage";

export type CartMeal = MealType;

export interface CartItem {
  mealId: string;
  meal: CartMeal;
  quantity: number;
  unitPrice: number;
}

interface CartState {
  items: CartItem[];
  // mealId -> quantity.store the changed cart items not yet sent to the server
  pendingItems: Record<string, number>;
  // mealId -> user-facing message (e.g. "Only 5 items available")
  errors: Record<string, string>;
  //ensure server-fetched cart items only overwrites local state once
  hydrated: boolean;
}

const initialState: CartState = {
  items: [],
  pendingItems: loadPendingCart(),
  errors: {},
  hydrated: false,
};

function availabilityError(meal: CartMeal): string | null {
  if (meal.remainingOrders <= 0) return "This meal is out of stock";
  return null;
}

const cartSlice = createSlice({
  name: "cart",
  initialState,
  reducers: {
    hydrateCart(state, action: PayloadAction<CartItem[]>) {
      if (state.hydrated) return;
      // pending local edits (e.g. restored from localStorage after a refresh) win over server state
      state.items = action.payload.map((item) => {
        const pendingQuantity = state.pendingItems[item.mealId];
        return pendingQuantity === undefined
          ? item
          : { ...item, quantity: pendingQuantity };
      });
      state.hydrated = true;
    },

    addItem(state, action: PayloadAction<{ meal: CartMeal }>) {
      const { meal } = action.payload;
      const existing = state.items.find((i) => i.mealId === meal.id);
      const nextQuantity = (existing?.quantity || 0) + 1;

      const stockError = availabilityError(meal);
      if (stockError) {
        state.errors[meal.id] = stockError;
        return;
      }
      if (nextQuantity > meal.remainingOrders) {
        state.errors[meal.id] = `Only ${meal.remainingOrders} item${meal.remainingOrders === 1 ? "" : "s"} available`;
        return;
      }

      delete state.errors[meal.id];
      state.pendingItems[meal.id] = nextQuantity;

      if (existing) {
        existing.quantity = nextQuantity;
      } else {
        state.items.push({
          mealId: meal.id,
          meal,
          quantity: 1,
          unitPrice: meal.price,
        });
      }
    },

    setQuantity(
      state,
      action: PayloadAction<{ mealId: string; quantity: number }>,
    ) {
      const { mealId, quantity } = action.payload;
      const existing = state.items.find((i) => i.mealId === mealId);
      if (!existing) return;

      if (quantity <= 0) {
        state.items = state.items.filter((i) => i.mealId !== mealId);
        state.pendingItems[mealId] = 0;
        delete state.errors[mealId];
        return;
      }

      if (quantity > existing.meal.remainingOrders) {
        state.errors[mealId] =
          `Only ${existing.meal.remainingOrders} item${existing.meal.remainingOrders === 1 ? "" : "s"} available`;
        return;
      }

      delete state.errors[mealId];
      existing.quantity = quantity;
      state.pendingItems[mealId] = quantity;
    },

    removeItem(state, action: PayloadAction<string>) {
      const mealId = action.payload;
      const existing = state.items.find((i) => i.mealId === mealId);
      if (!existing) return;

      const nextQuantity = existing.quantity - 1;

      if (nextQuantity <= 0) {
        state.items = state.items.filter((i) => i.mealId !== mealId);
        state.pendingItems[mealId] = 0;
      } else {
        existing.quantity = nextQuantity;
        state.pendingItems[mealId] = nextQuantity;
      }
      delete state.errors[mealId];
    },

    clearCart(state) {
      state.items.forEach((item) => {
        state.pendingItems[item.mealId] = 0;
      });
      state.items = [];
      state.errors = {};
    },

    clearError(state, action: PayloadAction<string>) {
      delete state.errors[action.payload];
    },

    markSynced(state, action: PayloadAction<string[]>) {
      action.payload.forEach((mealId) => {
        delete state.pendingItems[mealId];
      });
    },
  },
});

export const {
  hydrateCart,
  addItem,
  setQuantity,
  removeItem,
  clearCart,
  clearError,
  markSynced,
} = cartSlice.actions;

export default cartSlice.reducer;
