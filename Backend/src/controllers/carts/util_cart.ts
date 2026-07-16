import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { MealEntity } from "models/meal/meal.entity";
import { RouteError } from "configs/errors";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "CARTS");

export async function verifyMealIsOrderable(mealId: string) {
  const meal = await MealEntity.getMeal({ id: mealId });
  if (!meal) {
    logger.info(`Meal not found`, { mealId });
    throw new RouteError("Meal not found.", 404);
  }

  if (meal.availableDate < new Date()) {
    logger.info(`Meal is not available for order`, { mealId });
    throw new RouteError("Meal is not available for order.");
  }

  if (meal.remainingOrders <= 0) {
    logger.info(`Meal is sold out`, { mealId });
    throw new RouteError("Meal is sold out.");
  }

  return meal;
}

export async function getCustomerCartItems(
  customerId: string,
): Promise<{ cart: CartEntity; cartItems: CartItemEntity[] }> {
  const cart = await CartEntity.getCartWithItemsAndMeals(customerId);
  if (!cart || !cart.items.length) {
    return [] as any;
  }

  return { cart, cartItems: cart.items };
}

export async function getCustomerCartItem(
  customerId: string,
  mealId: string,
): Promise<CartItemEntity | undefined> {
  const cart = await CartEntity.findOne({ where: { userId: customerId } });
  if (!cart) {
    logger.info(`There is no cart for user`, { customerId, mealId });
    return;
  }

  const cartItem = await CartItemEntity.getItemByParams({
    cartId: cart.id,
    mealId,
  });

  if (!cartItem) {
    logger.info("this meal is not a cartItem", { customerId, mealId });
    return;
  }

  return cartItem;
}
