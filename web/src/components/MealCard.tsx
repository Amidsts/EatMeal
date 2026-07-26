import { useEffect } from "react";
import type { MealType } from "@/mock/types";
import { useCart } from "@/hooks/useCart";

type Props = {
  meal: MealType;
  onClick: () => void;
};

export function MealCard({ meal, onClick }: Props) {
  const { addToCart, updateQuantity, items, errors, dismissError } = useCart();
  const cartItem = items.find((i) => i.mealId === meal.id);
  const isSoldOut = meal.remainingOrders === 0;
  const error = errors[meal.id];

  useEffect(() => {
    if (!error) return;
    const timeout = setTimeout(() => dismissError(meal.id), 2000);
    return () => clearTimeout(timeout);
  }, [error, meal.id, dismissError]);

  return (
    <div
      className="rounded-2xl overflow-hidden border border-ring/20 bg-background cursor-pointer hover:shadow-md transition-shadow"
      onClick={onClick}
    >
      <div className="relative">
        <img
          src={meal.imageUrl}
          alt={meal.mealName}
          className="w-full h-40 object-cover"
        />
        {isSoldOut && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <span className="text-white font-semibold text-sm">Sold Out</span>
          </div>
        )}
      </div>

      <div className="p-3">
        <p className="font-semibold text-foreground text-sm leading-tight mb-1 line-clamp-1">
          {meal.mealName}
        </p>
        <div className="flex items-center justify-between">
          <span className="text-primary font-bold text-sm">
            ₦{meal.price.toLocaleString()}
          </span>
          {cartItem ? (
            <div
              className="flex items-center gap-1.5 bg-primary rounded-full px-1 py-1"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className="w-6 h-6 rounded-full flex items-center justify-center text-white text-base leading-none cursor-pointer"
                onClick={() => updateQuantity(meal.id, cartItem.quantity - 1)}
              >
                −
              </button>
              <span className="text-white text-xs font-bold w-4 text-center">
                {cartItem.quantity}
              </span>
              <button
                className="w-6 h-6 rounded-full flex items-center justify-center text-white text-base leading-none cursor-pointer"
                onClick={() => updateQuantity(meal.id, cartItem.quantity + 1)}
              >
                +
              </button>
            </div>
          ) : (
            <button
              className="w-7 h-7 rounded-full bg-primary text-white flex items-center justify-center text-lg leading-none disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              disabled={isSoldOut}
              onClick={(e) => {
                e.stopPropagation();
                addToCart(meal);
              }}
            >
              +
            </button>
          )}
        </div>
        {error && (
          <p className="text-xs text-destructive mt-1 text-right">{error}</p>
        )}
      </div>
    </div>
  );
}
