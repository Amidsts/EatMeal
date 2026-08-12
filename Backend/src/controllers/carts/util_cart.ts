import { In } from "typeorm";
import { RouteError } from "configs/errors";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { MealEntity } from "models/meal/meal.entity";
import { VerifyOrderableResponse, OrderabilityStatus } from "./carts_types";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "CARTS");

export async function verifyMealIsOrderable(
  items: { mealId: string; quantity: number; meal?: MealEntity }[],
): Promise<VerifyOrderableResponse[]> {
  const mealIds = items.map((item) => item.mealId);
  let meals = items.map((item) => {
    if (item.meal) {
      return item.meal;
    }
  });

  meals = meals.filter(Boolean);
  if (items.length !== meals.length) {
    meals = await MealEntity.getMeals({ id: In(mealIds) }, mealIds.length);

    const filteredMeals = mealIds.filter(
      (mealId) => !meals.some((meal) => meal.id === mealId),
    );
    if (filteredMeals.length) {
      logger.info("Meal not found", { mealId: filteredMeals });
      throw new RouteError(
        `Meal(s) not found: ${filteredMeals.join(", \n")}`,
        404,
      );
    }
  }

  const now = new Date();
  const errors: string[] = [];
  const results: VerifyOrderableResponse[] = [];

  for (const meal of meals) {
    if (meal.orderDeadline < now) {
      logger.info(`${meal.mealName} order deadline has passed`, {
        mealId: meal.id,
        orderDeadline: meal.orderDeadline,
      });
      errors.push(`The order deadline for ${meal.mealName} has passed`);
      continue;
    }

    if (meal.availableDate < now) {
      logger.info(`${meal.mealName} availableDate has passed`, {
        mealId: meal.id,
        availableDate: meal.availableDate,
      });
      errors.push(`${meal.mealName} is no longer available`);
      continue;
    }

    const requestedQuantity = items.find(
      (item) => item.mealId === meal.id,
    ).quantity;
    if (!positiveValue(requestedQuantity)) {
      errors.push(
        `Invalid quantity for ${meal.mealName}: ${requestedQuantity}`,
      );
      continue;
    }

    if (requestedQuantity === 0) {
      results.push({
        meal,
        status: OrderabilityStatus.ACCEPTED,
        requestedQuantity,
        acceptedQuantity: requestedQuantity,
      });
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

export function positiveValue(value: number) {
  return value > 0;
}
