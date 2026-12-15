// import { In } from "typeorm";
// import { RouteError } from "configs/errors";
// import { MealEntity } from "models/meal/meal.entity";
// import { CartItemEntity } from "models/cartItem/cart_item.entity";
// import { CartItem } from "./carts_types";
// import { getUser } from "controllers/auth/util_auth";
// import {
//   prepareCartItems,
//   getCustomerCartItem,
//   getCustomerCartItems,
// } from "./util_cart";
// import createLogger, { ModuleType } from "utils/logger";
// import { addMoney, multiplyMoney } from "utils/money";
// import { errors } from "utils/errors";
// import { UserRole } from "controllers/users/types_users";
// import { acquireRedlock, releaseRedlock } from "configs/redlock";
//
// const logger = createLogger(ModuleType.Controller, "CARTS");
//
// export async function updateCartItems({
//   customerId,
//   items,
// }: {
//   customerId: string;
//   items: {
//     mealId: string;
//     quantity: number;
//   }[];
// }) {
//   const user = await getUser(customerId);
//   if (user.role !== UserRole.CUSTOMER) {
//     logger.info(errors.NOT_A_CUSTOMER(user.firstName), { customerId });
//     throw new RouteError({ message: errors.NOT_A_CUSTOMER(user.firstName) }, 400);
//   }
//
//   const CART_UPDATE_LOCK_TTL_MS = 60_000;
//
//   const { acquiredRedlock, lockExists } = await acquireRedlock(
//     `cart:update:${customerId}`,
//     CART_UPDATE_LOCK_TTL_MS,
//   );
//   if (lockExists) {
//     throw new RouteError({ message: errors.CART_UPDATE_IN_PROGRESS }, 409);
//   }
//
//   try {
//     const cartItems = await prepareCartItems(items);
//     const { cart, cartItems: existingCartItems } =
//       await getCustomerCartItems(customerId);
//     const reasons: string[] = [];
//
//     const mealIds = new Set(cartItems.map((item) => item.mealId));
//
//     // report each requested meal that prepareCartItems dropped (meal not found or
//     // negative quantity); Set dedupes so a repeated mealId is reported once
//     for (const mealId of new Set(items.map((item) => item.mealId))) {
//       if (!mealIds.has(mealId)) {
//         reasons.push(errors.CANNOT_ADD_MEAL_TO_CART(mealId));
//       }
//     }
//
//     const existingCartItemByMealId = new Map(
//       existingCartItems.map((cartItem) => [cartItem.mealId, cartItem]),
//     );
//
//     const newCartItems: {
//       cartId: string;
//       mealId: string;
//       cookId: string;
//       quantity: number;
//     }[] = [];
//     const updatedCartItems: { id: string; quantity: number }[] = [];
//     const removedCartItemIds: string[] = [];
//
//     for (const { meal, quantity } of cartItems) {
//       if (meal.cookId === customerId) {
//         logger.info("customer cannot add own meal to cart", {
//           customerId,
//           mealId: meal.id,
//         });
//         reasons.push(errors.CANNOT_ORDER_OWN_MEAL(meal.mealName));
//         continue;
//       }
//
//       const cartItem = existingCartItemByMealId.get(meal.id);
//       if (!cartItem) {
//         if (quantity > 0) {
//           newCartItems.push({
//             cartId: cart.id,
//             mealId: meal.id,
//             cookId: meal.cookId,
//             quantity,
//           });
//         }
//         continue;
//       }
//
//       if (quantity === 0) {
//         removedCartItemIds.push(cartItem.id);
//         continue;
//       }
//       updatedCartItems.push({ id: cartItem.id, quantity });
//     }
//
//     // allSettled (not all) so every write has finished before `finally`
//     // releases the lock, even when one of them fails
//     const settled = await Promise.allSettled([
//       CartItemEntity.insertCartItems(newCartItems),
//       CartItemEntity.updateCartItemQuantities(updatedCartItems),
//       removedCartItemIds.length &&
//         CartItemEntity.deleteCartItem({ id: In(removedCartItemIds) }),
//     ]);
//     const failed = settled.find(
//       (result): result is PromiseRejectedResult => result.status === "rejected",
//     );
//     if (failed) {
//       logger.error("cart update partially failed", {
//         customerId,
//         cartId: cart.id,
//         error: failed.reason,
//       });
//       throw failed.reason;
//     }
//
//     logger.info("cart updated", {
//       customerId,
//       cartId: cart.id,
//       added: newCartItems.length,
//       updated: updatedCartItems.length,
//       removed: removedCartItemIds.length,
//     });
//
//     return reasons;
//   } finally {
//     await releaseRedlock(acquiredRedlock);
//   }
// }
//
// export async function getCartItems(customerId: string) {
//   await getUser(customerId);
//
//   const { cartItems } = await getCustomerCartItems(customerId);
//   const total = addMoney(
//     "0",
//     ...cartItems.map((item) => multiplyMoney(item.meal.price, item.quantity)),
//   );
//
//   return { items: cartItems, total };
// }
//
// export async function getCartItem(
//   customerId: string,
//   mealId: string,
// ): Promise<CartItem | undefined> {
//   await getUser(customerId);
//
//   let meal = await MealEntity.getMeal({ id: mealId });
//   if (!meal) {
//     logger.info("Meal not found", { mealId });
//     throw new RouteError({ message: "Meal not found." });
//   }
//
//   const cartItem = await getCustomerCartItem(customerId, mealId);
//   if (!cartItem) {
//     logger.info("This meal is not a cart Item", { mealId, customerId });
//     throw new RouteError({ message: "This meal is not a cart Item" }, 404);
//   }
//
//   return cartItem;
// }
