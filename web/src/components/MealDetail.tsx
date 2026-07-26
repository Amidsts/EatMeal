import type { MealType } from "@/mock/types";
import { useCart } from "@/hooks/useCart";
import { Button } from "@/ui";

type Props = {
  meal: MealType;
  onClose: () => void;
};

export function MealDetail({ meal, onClose }: Props) {
  const { addToCart, removeFromCart, updateQuantity, items, errors } = useCart();
  const cartItem = items.find((i) => i.mealId === meal.id);
  const isSoldOut = meal.remainingOrders === 0;
  const error = errors[meal.id];

  const deadline = new Date(meal.orderDeadline).toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-background w-full max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={meal.imageUrl}
          alt={meal.mealName}
          className="w-full h-56 object-cover rounded-t-3xl sm:rounded-t-2xl"
        />

        <div className="p-6">
          <div className="flex items-start justify-between mb-1">
            <h2 className="text-xl font-bold text-foreground flex-1 pr-4">
              {meal.mealName}
            </h2>
            <span className="text-primary font-bold text-lg">
              ₦{meal.price.toLocaleString()}
            </span>
          </div>

          <div className="flex items-center gap-2 mb-4">
            <img
              src={meal.cook.profileImageUrl}
              alt={meal.cook.fullName}
              className="w-6 h-6 rounded-full object-cover"
            />
            <span className="text-sm text-foreground/60">
              {meal.cook.fullName}
            </span>
            <span className="text-xs text-foreground/40">
              ⭐ {meal.cook.rating} ({meal.cook.totalReviews})
            </span>
          </div>

          <p className="text-sm text-foreground/70 mb-5 leading-relaxed">
            {meal.description}
          </p>

          <div className="grid grid-cols-2 gap-3 mb-5">
            <Detail label="Quantity" value={`${meal.quantityValue} ${meal.quantityUnit}`} />
            <Detail label="Remaining" value={`${meal.remainingOrders} of ${meal.maxOrders}`} />
            <Detail label="Delivery" value={meal.deliveryOption} />
            <Detail
              label="Delivery fee"
              value={meal.deliveryFee === 0 ? "Free" : `₦${meal.deliveryFee}`}
            />
            <Detail label="Order by" value={deadline} />
            {meal.pickupAddress && (
              <Detail label="Pickup" value={meal.pickupAddress} />
            )}
          </div>

          {isSoldOut ? (
            <Button variant="outline" className="w-full h-[52px]" disabled>
              Sold Out
            </Button>
          ) : cartItem ? (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-3 flex-1 border border-ring rounded-xl px-4 h-[52px] justify-between">
                <button
                  className="text-xl text-foreground cursor-pointer"
                  onClick={() => updateQuantity(meal.id, cartItem.quantity - 1)}
                >
                  −
                </button>
                <span className="font-semibold">{cartItem.quantity}</span>
                <button
                  className="text-xl text-primary cursor-pointer"
                  onClick={() => updateQuantity(meal.id, cartItem.quantity + 1)}
                >
                  +
                </button>
              </div>
              <Button
                variant="outline"
                className="h-[52px] px-4 text-destructive border-destructive"
                onClick={() => removeFromCart(meal.id)}
              >
                Remove
              </Button>
            </div>
          ) : (
            <Button
              variant="default"
              className="w-full h-[52px]"
              onClick={() => addToCart(meal)}
            >
              Add to Cart — ₦{meal.price.toLocaleString()}
            </Button>
          )}
          {error && (
            <p className="text-xs text-destructive mt-2 text-center">{error}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-ring/5 rounded-xl p-3">
      <p className="text-xs text-foreground/50 mb-0.5">{label}</p>
      <p className="text-sm font-medium text-foreground capitalize">{value}</p>
    </div>
  );
}
