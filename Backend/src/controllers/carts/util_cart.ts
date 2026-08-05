import { In } from "typeorm";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { MealEntity } from "models/meal/meal.entity";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "CARTS");

//push items that match any of the check in an array called ''
//return two arrays: one array contains meals that enters none of the checks and one array contains meals that enters any of the checks
export async function verifyMealIsOrderable(
  mealIds: string[],
): Promise<MealEntity[]> {
  const meals = await MealEntity.getMeals({ id: In(mealIds) }, mealIds.length);

  return mealIds
    .map((mealId) => {
      const meal = meals.find((m) => m.id === mealId);
      if (!meal) {
        logger.info(`Meal not found`, { mealId });
        return;
      }


      //TODO: 
      // - consider how to handle meal in the commented state later
      // - for now, leave them commented
      // if (meal.availableDate < new Date()) {
      //   logger.info(`Meal ${meal.mealName} is not available for order`, { mealId });
      //   return;
      // }

      // if (meal.remainingOrders <= 0) {
      //   logger.info(`Meal ${meal.mealName} is sold out`, { mealId });
      //   return;
      // }

      return meal;
    })
    .filter((meal): meal is MealEntity => Boolean(meal));
}

export async function getCustomerCartItems(
  customerId: string,
): Promise<{ cart: CartEntity; cartItems: CartItemEntity[] }> {
  await CartEntity.getOrCreateCart(customerId);
  const cart = await CartEntity.getCartWithItemsAndMeals(customerId);
  if (!cart || !cart.items.length) {
    return { cart, cartItems: [] };
  }

  return { cart, cartItems: cart.items };
}

export async function getCustomerCartItem(
  customerId: string,
  mealId: string,
): Promise<CartItemEntity | undefined> {
  const cart = await CartEntity.getOrCreateCart(customerId);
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
