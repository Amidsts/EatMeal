import { RouteError } from "configs/errors";
import { MealEntity } from "models/meal/meal.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { CartItem, OrderabilityStatus } from "./carts_types";
import { getUser } from "controllers/auth/util_auth";
import {
  getCustomerCartItem,
  getCustomerCartItems,
  positiveValue,
  verifyMealIsOrderable,
} from "./util_cart";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "CARTS");

export async function updateCartItems({
  customerId,
  items,
}: {
  customerId: string;
  items: {
    mealId: string;
    quantity: number;
  }[];
}) {
  await getUser(customerId);

  const results = await verifyMealIsOrderable(items);
  const { cart, cartItems } = await getCustomerCartItems(customerId);
  let reasons: string[] = [];

  await Promise.all(
    results.map(
      async ({ meal, status, requestedQuantity, acceptedQuantity, reason }) => {
        if (status === OrderabilityStatus.REJECTED) {
          logger.info("Skipping unorderable meal", {
            customerId,
            mealId: meal.id,
            reason,
          });
          reasons.push(reason);
          return;
        }

        // PARTIAL is capped to the meal's remaining stock; ACCEPTED keeps the requested quantity as-is
        if (requestedQuantity > acceptedQuantity) {
          reasons.push(reason);
        }
        const quantity = acceptedQuantity;
        if (!positiveValue(quantity)) {
          throw new RouteError(
            `Invalid quantity for ${meal.mealName}: ${requestedQuantity}`,
            400,
          );
        }

        const cartItem = cartItems.find((ci) => ci.mealId === meal.id);
        try {
          if (!cartItem) {
            if (quantity === 0) {
              logger.info("Meal not in cart", {
                customerId,
                mealId: meal.id,
                quantity,
                availableQuantity: meal.remainingOrders,
              });
              return;
            }

            const newCartItem = await CartItemEntity.createCartItem({
              cartId: cart.id,
              mealId: meal.id,
              cookId: meal.cookId,
              quantity,
            });

            logger.info(`Added meal to cart`, {
              mealId: meal.id,
              quantity,
              newCartItem,
            });
            return;
          }

          if (quantity === 0) {
            await CartItemEntity.deleteCartItem({ id: cartItem.id });
            logger.info(`Removed meal from cart`, { mealId: meal.id });
            return;
          }

          await CartItemEntity.updateCartItem(
            { id: cartItem.id },
            { quantity },
          );
          logger.info(`Updated quantity for meal in cart`, {
            mealId: meal.id,
            quantity,
          });
          return;
        } catch (error) {
          logger.error(
            `error updating cart item mealId:${meal.id}, errorMessage:${error.message}`,
            error,
          );
        }
      },
    ),
  );

  return reasons;
}

export async function getCartItems(customerId: string) {
  await getUser(customerId);

  const { cartItems } = await getCustomerCartItems(customerId);
  const total = cartItems.reduce(
    (sum, item) => sum + item.meal.price * item.quantity,
    0,
  );

  return { items: cartItems, total };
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
