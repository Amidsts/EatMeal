import { useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { RootState, AppDispatch } from "@/store";
import {
  addItem,
  removeItem,
  setQuantity,
  clearCart as clearCartAction,
  clearError,
  hydrateCart,
  type CartMeal,
} from "@/store/cartSlice";
import { useGetCartItemsQuery } from "@/store/api";
import { useMockData } from "@/lib/config";

export function useCart() {
  const dispatch = useDispatch<AppDispatch>();
  const items = useSelector((state: RootState) => state.cart.items);
  const errors = useSelector((state: RootState) => state.cart.errors);

  const { data } = useGetCartItemsQuery(undefined, { skip: useMockData });
  const hydratedRef = useRef(false);

  useEffect(() => {
    if (useMockData || hydratedRef.current || !data) return;

    dispatch(
      hydrateCart(
        data.items.map((item) => ({
          mealId: item.mealId,
          meal: item.meal,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      ),
    );
    hydratedRef.current = true;
  }, [data, dispatch]);

  const addToCart = (meal: CartMeal) => dispatch(addItem({ meal }));
  const removeFromCart = (mealId: string) => dispatch(removeItem(mealId));
  const updateQuantity = (mealId: string, quantity: number) =>
    dispatch(setQuantity({ mealId, quantity }));
  const clearCart = () => dispatch(clearCartAction());
  const dismissError = (mealId: string) => dispatch(clearError(mealId));

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
  const totalPrice = items.reduce(
    (sum, i) => sum + i.unitPrice * i.quantity,
    0,
  );

  return {
    items,
    errors,
    addToCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    dismissError,
    totalItems,
    totalPrice,
  };
}
