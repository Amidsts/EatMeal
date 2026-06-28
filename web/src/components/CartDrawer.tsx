import { useCart } from "@/hooks/useCart";
import { Button } from "@/ui";

type Props = {
  onClose: () => void;
};

export function CartDrawer({ onClose }: Props) {
  const { items, updateQuantity, removeFromCart, totalPrice, clearCart } = useCart();

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-background w-full max-w-sm h-full flex flex-col shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-ring/20">
          <h2 className="text-lg font-bold text-foreground">Your Cart</h2>
          <button className="text-foreground/50 cursor-pointer text-xl" onClick={onClose}>
            ✕
          </button>
        </div>

        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-foreground/40">
            <span className="text-5xl">🛒</span>
            <p className="text-sm">Your cart is empty</p>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-4 flex flex-col gap-4">
              {items.map((item) => (
                <div key={item.id} className="flex gap-3">
                  <img
                    src={item.meal.imageUrl}
                    alt={item.meal.mealName}
                    className="w-16 h-16 rounded-xl object-cover flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-foreground line-clamp-1">
                      {item.meal.mealName}
                    </p>
                    <p className="text-xs text-foreground/50 mb-2">
                      ₦{item.unitPrice.toLocaleString()} each
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        className="w-6 h-6 rounded-full border border-ring/30 flex items-center justify-center text-sm cursor-pointer"
                        onClick={() => updateQuantity(item.meal.id, item.quantity - 1)}
                      >
                        −
                      </button>
                      <span className="text-sm font-medium w-4 text-center">
                        {item.quantity}
                      </span>
                      <button
                        className="w-6 h-6 rounded-full border border-ring/30 flex items-center justify-center text-sm text-primary cursor-pointer"
                        onClick={() => updateQuantity(item.meal.id, item.quantity + 1)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-col items-end justify-between">
                    <span className="text-sm font-bold text-primary">
                      ₦{(item.unitPrice * item.quantity).toLocaleString()}
                    </span>
                    <button
                      className="text-xs text-destructive cursor-pointer"
                      onClick={() => removeFromCart(item.meal.id)}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="px-6 py-5 border-t border-ring/20 flex flex-col gap-3">
              <div className="flex justify-between text-sm">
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
    </div>
  );
}
