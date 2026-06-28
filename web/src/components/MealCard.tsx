import type { Meal } from "@/mock/types";
import { useCart } from "@/hooks/useCart";

type Props = {
  meal: Meal;
  onClick: () => void;
};

export function MealCard({ meal, onClick }: Props) {
  const { addToCart, items } = useCart();
  const cartItem = items.find((i) => i.meal.id === meal.id);
  const isSoldOut = meal.remainingOrders === 0;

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
        <p className="text-xs text-foreground/60 mb-2 line-clamp-1">
          by {meal.cook.fullName}
        </p>
        <div className="flex items-center justify-between">
          <span className="text-primary font-bold text-sm">
            ₦{meal.price.toLocaleString()}
          </span>
          <button
            className="w-7 h-7 rounded-full bg-primary text-white flex items-center justify-center text-lg leading-none disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            disabled={isSoldOut}
            onClick={(e) => {
              e.stopPropagation();
              addToCart(meal);
            }}
          >
            {cartItem ? "✓" : "+"}
          </button>
        </div>
      </div>
    </div>
  );
}
