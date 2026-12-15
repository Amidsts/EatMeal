// import { In } from "typeorm";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
// import { MealEntity } from "models/meal/meal.entity";
// import { VerifyOrderableResponse, OrderabilityStatus } from "./carts_types";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "CARTS");

// export async function verifyMealIsOrderable(
//   items: { mealId: string; quantity: number; meal?: MealEntity }[],
// ): Promise<VerifyOrderableResponse[]> {
//   const results: VerifyOrderableResponse[] = [];
//   if (!items.length) {
//     return [];
//   }
//
//   const meals = items.map((item) => item?.meal).filter(Boolean) as MealEntity[];
//   const mealIds = [
//     ...new Set(items.filter((item) => !item?.meal).map((item) => item?.mealId)),
//   ];
//
//   if (mealIds.length) {
//     const fetchedMeals =
//       (await MealEntity.getMeals({ id: In(mealIds) }, mealIds.length)) ?? [];
//
//     const notFoundMealIds = mealIds.filter(
//       (mealId) => !fetchedMeals.some((meal) => meal.id === mealId),
//     );
//     if (notFoundMealIds.length) {
//       logger.info("meals not found", { mealIds: notFoundMealIds });
//     }
//
//     meals.push(...fetchedMeals);
//   }
//
//   // TODO:verify the meal cook's next availability
//
//   for (const meal of meals) {
//     const requestedQuantity = items.find(
//       (item) => item.mealId === meal.id,
//     )!.quantity;
//     if (!positiveValue(requestedQuantity)) {
//       logger.info("Invalid cart item quantity: ", { requestedQuantity });
//
//       continue;
//     }
//
//     if (meal.remainingOrders <= 0) {
//       logger.info(`Meal ${meal.mealName} is sold out`, { mealId: meal.id });
//       results.push({
//         meal,
//         status: OrderabilityStatus.REJECTED,
//         reason: `${meal.mealName} is out of stock`,
//         requestedQuantity,
//         availableQuantity: 0,
//       });
//       continue;
//     }
//
//     if (meal.remainingOrders < requestedQuantity) {
//       logger.info(`${meal.mealName} has partial stock`, {
//         mealId: meal.id,
//         requestedQuantity,
//         availableQuantity: meal.remainingOrders,
//       });
//       results.push({
//         meal,
//         status: OrderabilityStatus.PARTIAL,
//         reason: `Only ${meal.remainingOrders} of ${meal.mealName} left`,
//         requestedQuantity,
//         availableQuantity: meal.remainingOrders,
//       });
//       continue;
//     }
//
//     results.push({
//       meal,
//       status: OrderabilityStatus.ACCEPTED,
//       requestedQuantity,
//       availableQuantity: requestedQuantity,
//     });
//   }
//
//   return results;
// }
//
// export async function prepareCartItems(
//   items: { mealId: string; quantity: number }[],
// ): Promise<{ mealId: string; quantity: number; meal: MealEntity }[]> {
//   const quantityByMealId = new Map<string, number>();
//   for (const { mealId, quantity } of items) {
//     if (quantity < 0) {
//       logger.info("invalid cart item quantity", { mealId, quantity });
//       continue;
//     }
//     quantityByMealId.set(mealId, quantity);
//   }
//
//   const mealIds = [...quantityByMealId.keys()];
//   if (!mealIds.length) {
//     return [];
//   }
//
//   const meals =
//     (await MealEntity.getMeals({ id: In(mealIds) }, mealIds.length)) ?? [];
//
//   const notFoundMealIds = mealIds.filter(
//     (mealId) => !meals.some((meal) => meal.id === mealId),
//   );
//   if (notFoundMealIds.length) {
//     logger.info("meal not found", { mealIds: notFoundMealIds });
//   }
//
//   return meals.map((meal) => ({
//     mealId: meal.id,
//     quantity: quantityByMealId.get(meal.id)!,
//     meal,
//   }));
// }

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
