import { InternalError, RouteError } from "configs/errors";
import { MealEntity } from "models/meal/meal.entity";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { CartItem } from "./carts_types";
import { getUser } from "controllers/auth/util_auth";
import { getCustomerCartItem, getCustomerCartItems, verifyMealIsOrderable } from "./util_cart";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "CARTS");

export async function updateCart({
  customerId,
  mealId,
  quantity,
}: {
  customerId: string;
  mealId: string;
  quantity: number;
}) {
  await getUser(customerId);
  const meal = await verifyMealIsOrderable(mealId);

  const { cart, cartItems } = await getCustomerCartItems(customerId);
  let cartItem = cartItems.find((item) => item.mealId === meal.id);

  if (!cartItem) {
    if (quantity <= 0) {
      logger.info("Meal not in cart", {
        customerId,
        mealId,
      });

      return cartItems;
    }

    const cartItem = await CartItemEntity.createCartItem({
      cartId: cart.id,
      mealId: meal.id,
      cookId: meal.cookId,
      quantity,
      unitPrice: meal.price,
      availableDate: meal.availableDate,
    });

    logger.info(`Added meal to cart`, { mealId, quantity });
    return cartItem;
  }

  if (quantity <= 0) {
    await CartItemEntity.deleteCartItem({ id: cartItem.id });
    logger.info(`Removed meal from cart`, { mealId });
    return;
  }

  cartItem = await CartItemEntity.updateCartItem(
    { id: cartItem.id },
    { quantity },
  );
  logger.info(`Updated quantity for meal in cart`, { mealId, quantity });
  return cartItem;
}

export async function getCartItems(customerId: string) {
  await getUser(customerId);

  const { cartItems } = await getCustomerCartItems(customerId);
  return cartItems;
}

export async function getCartItem(
  customerId: string,
  mealId: string,
): Promise<CartItem | undefined> {
  await getUser(customerId);

  let meal = await MealEntity.getMeal({ id: mealId });
  if (!meal) {
    logger.info("Meal not found", { mealId });
    throw new RouteError("Meal not found.");
  }

  const cartItem = await getCustomerCartItem(customerId, mealId);
  if (!cartItem) {
    logger.info("This meal is not a cart Item", { mealId, customerId });
    throw new RouteError("This meal is not a cart Item", 404);
  }

  return cartItem;
}
