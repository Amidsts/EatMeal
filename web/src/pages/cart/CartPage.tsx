import { useNavigate } from "react-router-dom";
import { ChevronLeft, ShoppingCart } from "lucide-react";
import { useCart } from "@/hooks";
import { Button } from "@/ui";

export function CartPage() {
  const navigate = useNavigate();
  const { items, updateQuantity, removeFromCart, errors, totalPrice, clearCart } =
    useCart();

  return (
    <div className="max-w-screen-md mx-auto px-4 py-6 min-h-[calc(100vh-4rem)] flex flex-col">
      <div className="flex items-center gap-3 mb-6">
        <button
          type="button"
          aria-label="Back"
          className="w-9 h-9 rounded-full flex items-center justify-center border border-ring/20 cursor-pointer"
          onClick={() => navigate(-1)}
        >
          <ChevronLeft size={18} className="text-foreground/70" />
        </button>
        <h1 className="text-lg font-bold text-foreground">Your Cart</h1>
      </div>

      {items.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 text-foreground/40">
          <ShoppingCart size={48} strokeWidth={1.5} />
          <p className="text-sm">Your cart is empty</p>
          <Button variant="default" onClick={() => navigate("/home")}>
            Browse meals
          </Button>
        </div>
      ) : (
        <>
          <div className="flex-1 flex flex-col gap-4 sm:gap-5">
            {items.map((item) => {
              const isOutOfStock = item.meal.remainingOrders === 0;
              const isOverStock =
                !isOutOfStock && item.quantity > item.meal.remainingOrders;
              const error = errors[item.mealId];

              return (
                <div
                  key={item.mealId}
                  className="flex gap-3 sm:gap-4 border-b border-ring/10 pb-4"
                >
                  <div className="relative flex-shrink-0">
                    <img
                      src={item.meal.imageUrl}
                      alt={item.meal.mealName}
                      className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover"
                    />
                    {isOutOfStock && (
                      <div className="absolute inset-0 bg-black/50 rounded-xl flex items-center justify-center">
                        <span className="text-white text-[10px] font-semibold text-center px-1">
                          Out of stock
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm sm:text-base font-semibold text-foreground line-clamp-1">
                      {item.meal.mealName}
                    </p>
                    <p className="text-xs sm:text-sm text-foreground/50 mb-2">
                      ₦{item.meal.price.toLocaleString()} each
                    </p>
                    {isOutOfStock ? (
                      <p className="text-xs text-destructive">
                        No longer available
                      </p>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          className="w-7 h-7 rounded-full border border-ring/30 flex items-center justify-center text-sm cursor-pointer"
                          onClick={() =>
                            updateQuantity(item.mealId, item.quantity - 1)
                          }
                        >
                          −
                        </button>
                        <span className="text-sm font-medium w-5 text-center">
                          {item.quantity}
                        </span>
                        <button
                          className="w-7 h-7 rounded-full border border-ring/30 flex items-center justify-center text-sm text-primary cursor-pointer"
                          onClick={() =>
                            updateQuantity(item.mealId, item.quantity + 1)
                          }
                        >
                          +
                        </button>
                      </div>
                    )}
                    {(isOverStock || error) && (
                      <p className="text-xs text-destructive mt-1">
                        {error ?? `Only ${item.meal.remainingOrders} left — reduce quantity`}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col items-end justify-between">
                    <span className="text-sm sm:text-base font-bold text-primary">
                      ₦{(item.meal.price * item.quantity).toLocaleString()}
                    </span>
                    <button
                      className="text-xs text-destructive cursor-pointer"
                      onClick={() => removeFromCart(item.mealId)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="sticky bottom-0 bg-background border-t border-ring/20 pt-4 mt-4 flex flex-col gap-3">
            <div className="flex justify-between text-sm sm:text-base">
              <span className="text-foreground/60">Subtotal</span>
              <span className="font-bold text-foreground">
                ₦{totalPrice.toLocaleString()}
              </span>
            </div>
            <Button variant="default" className="w-full h-[52px]">
              Proceed to Checkout
            </Button>
            <button
              className="text-xs text-foreground/40 text-center cursor-pointer"
              onClick={clearCart}
            >
              Clear cart
            </button>
          </div>
        </>
      )}
    </div>
  );
}
