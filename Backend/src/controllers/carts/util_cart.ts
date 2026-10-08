import { In } from "typeorm";
import { InternalError, RouteError } from "configs/errors";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { MealEntity } from "models/meal/meal.entity";
import { VerifyOrderableResponse, OrderabilityStatus } from "./carts_types";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "CARTS");

export async function verifyMealIsOrderable(
  items: { mealId: string; quantity: number; meal?: MealEntity }[],
): Promise<VerifyOrderableResponse[]> {
  if (!items.length) {
    return [];
  }

  const meals = items.map((item) => item?.meal).filter(Boolean) as MealEntity[];
  const missingMealIds = [
    ...new Set(
      items
        .filter((item) => !item?.meal)
        .map((item) => item?.mealId),
    ),
  ]

  if (missingMealIds.length) {
    const fetchedMeals =
      (await MealEntity.getMeals(
        { id: In(missingMealIds) },
        missingMealIds.length,
      )) ?? [];

    const notFoundMealIds = missingMealIds.filter(
      (mealId) => !fetchedMeals.some((meal) => meal.id === mealId),
    );
    if (notFoundMealIds.length) {
      logger.info("meal not found", { mealIds: notFoundMealIds });
      throw new InternalError(
        `Meal(s) not found: ${notFoundMealIds.join(", ")}`
      );
    }

    meals.push(...fetchedMeals);
  }

  const errors: string[] = [];
  const results: VerifyOrderableResponse[] = [];

  // TODO:verify the meal cook's next availability

  for (const meal of meals) {
    const requestedQuantity = items.find(
      (item) => item.mealId === meal.id,
    )!.quantity;
    if (!positiveValue(requestedQuantity)) {
      errors.push(
        `Invalid quantity for ${meal.mealName}: ${requestedQuantity}`,
      );
      continue;
    }

    if (meal.remainingOrders <= 0) {
      logger.info(`Meal ${meal.mealName} is sold out`, { mealId: meal.id });
      results.push({
        meal,
        status: OrderabilityStatus.REJECTED,
        reason: `${meal.mealName} is out of stock`,
        requestedQuantity,
        acceptedQuantity: 0,
      });
      continue;
    }

    if (meal.remainingOrders < requestedQuantity) {
      logger.info(`${meal.mealName} has partial stock`, {
        mealId: meal.id,
        requestedQuantity,
        availableQuantity: meal.remainingOrders,
      });
      results.push({
        meal,
        status: OrderabilityStatus.PARTIAL,
        reason: `Only ${meal.remainingOrders} of ${meal.mealName} left`,
        requestedQuantity,
        acceptedQuantity: meal.remainingOrders,
      });
      continue;
    }

    results.push({
      meal,
      status: OrderabilityStatus.ACCEPTED,
      requestedQuantity,
      acceptedQuantity: requestedQuantity,
    });
  }

  if (errors.length) {
    throw new RouteError(errors.join("\n"), 400);
  }

  return results;
}

export async function getCustomerCartItems(
  customerId: string,
): Promise<{ cart: CartEntity; cartItems: CartItemEntity[] }> {
  const cart = await CartEntity.getOrCreateCart(customerId);
  const cartItems = await CartItemEntity.getItemsByParams({ cartId: cart.id });
  return { cart, cartItems };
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

export function positiveValue(value: number) {
  return value >= 0;
}
