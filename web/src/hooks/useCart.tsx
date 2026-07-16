import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { CartItem, Meal } from "@/mock/types";
import { useMockData, BASE_URL } from "@/lib/config";
import { store } from "@/store";
import {
  useGetCartItemsQuery,
  useGetMealsQuery,
  useUpdateCartItemMutation,
} from "@/store/api";

type CartContextType = {
  items: CartItem[];
  addToCart: (meal: Meal) => void;
  removeFromCart: (mealId: string) => void;
  updateQuantity: (mealId: string, quantity: number) => void;
  clearCart: () => void;
  totalItems: number;
  totalPrice: number;
};

const CartContext = createContext<CartContextType | null>(null);

const SYNC_DELAY_MS = 5000;

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [updateCartItem] = useUpdateCartItemMutation();

  // Server-backed cart: hydrate from the API and debounce-sync quantity changes back to it.
  // In development (useMockData) the cart stays fully local, exactly like before.
  const { data: cartItems } = useGetCartItemsQuery(undefined, {
    skip: useMockData,
  });
  const { data: meals } = useGetMealsQuery(undefined, { skip: useMockData });
  const hydratedRef = useRef(false);

  useEffect(() => {
    if (useMockData || hydratedRef.current) return;
    if (!cartItems || !meals) return;

    const joined: CartItem[] = cartItems.reduce<CartItem[]>((acc, item) => {
      const meal = meals.find((m) => m.id === item.mealId);
      if (!meal) return acc;
      acc.push({
        id: `cart-${meal.id}`,
        meal,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      });
      return acc;
    }, []);

    setItems(joined);
    hydratedRef.current = true;
  }, [cartItems, meals]);

  // Per-meal debounce timers + the latest quantity pending sync for each meal.
  const pendingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pendingQuantities = useRef<Record<string, number>>({});

  const flushMealSync = (mealId: string) => {
    const quantity = pendingQuantities.current[mealId];
    delete pendingQuantities.current[mealId];
    delete pendingTimers.current[mealId];
    if (quantity === undefined) return;
    updateCartItem({ mealId, quantity });
  };

  const scheduleSync = (mealId: string, quantity: number) => {
    if (useMockData) return;

    pendingQuantities.current[mealId] = quantity;

    clearTimeout(pendingTimers.current[mealId]);
    pendingTimers.current[mealId] = setTimeout(() => {
      flushMealSync(mealId);
    }, SYNC_DELAY_MS);
  };

  // Flush any pending debounced updates immediately if the user navigates away,
  // switches tabs, or closes the tab before the 5s window elapses. `fetch` with
  // `keepalive` (rather than sendBeacon) is used so the Authorization header
  // still goes out, and the request is allowed to outlive the page unload.
  useEffect(() => {
    if (useMockData) return;

    const flushAllPending = () => {
      const mealIds = Object.keys(pendingQuantities.current);
      if (!mealIds.length) return;

      const token = store.getState().auth.accessToken;
      mealIds.forEach((mealId) => {
        const quantity = pendingQuantities.current[mealId];
        clearTimeout(pendingTimers.current[mealId]);
        delete pendingTimers.current[mealId];
        delete pendingQuantities.current[mealId];

        fetch(`${BASE_URL}/cart/update`, {
          method: "PATCH",
          keepalive: true,
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ mealId, quantity }),
        }).catch(() => {
          // best-effort: the page is unloading, nothing to recover here
        });
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushAllPending();
    };

    window.addEventListener("pagehide", flushAllPending);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("pagehide", flushAllPending);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const addToCart = (meal: Meal) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.meal.id === meal.id);
      const quantity = existing ? existing.quantity + 1 : 1;
      scheduleSync(meal.id, quantity);

      if (existing) {
        return prev.map((i) =>
          i.meal.id === meal.id ? { ...i, quantity } : i,
        );
      }
      return [
        ...prev,
        { id: `cart-${meal.id}`, meal, quantity: 1, unitPrice: meal.price },
      ];
    });
  };

  const removeFromCart = (mealId: string) => {
    scheduleSync(mealId, 0);
    setItems((prev) => prev.filter((i) => i.meal.id !== mealId));
  };

  const updateQuantity = (mealId: string, quantity: number) => {
    if (quantity <= 0) {
      removeFromCart(mealId);
      return;
    }
    scheduleSync(mealId, quantity);
    setItems((prev) =>
      prev.map((i) => (i.meal.id === mealId ? { ...i, quantity } : i)),
    );
  };

  const clearCart = () => {
    if (!useMockData) {
      // Clearing is a decisive action, not a rapid succession of clicks — sync immediately
      // instead of waiting out the debounce window.
      items.forEach((item) => {
        clearTimeout(pendingTimers.current[item.meal.id]);
        delete pendingTimers.current[item.meal.id];
        delete pendingQuantities.current[item.meal.id];
        updateCartItem({ mealId: item.meal.id, quantity: 0 });
      });
    }
    setItems([]);
  };

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
  const totalPrice = items.reduce(
    (sum, i) => sum + i.unitPrice * i.quantity,
    0,
  );

  return (
    <CartContext.Provider
      value={{
        items,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        totalItems,
        totalPrice,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  // if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
