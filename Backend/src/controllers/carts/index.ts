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
import { addMoney, multiplyMoney } from "utils/money";
import { errors } from "utils/errors";
import { UserRole } from "controllers/users/types_users";
import { acquireRedlock, releaseRedlock } from "configs/redlock";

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
  const user = await getUser(customerId);
  if (user.role !== UserRole.CUSTOMER) {
    logger.info(errors.NOT_A_CUSTOMER(user.fullName), { customerId });
    throw new RouteError(errors.NOT_A_CUSTOMER(user.fullName), 400);
  }

  const results = await verifyMealIsOrderable(items);

  //serialise cart updates per customer so concurrent requests don't race on create
  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `cart:update:${customerId}`,
  );
  if (lockExists) {
    throw new RouteError(errors.CART_UPDATE_IN_PROGRESS, 409);
  }

  try {
    const { cart, cartItems } = await getCustomerCartItems(customerId);
    const reasons: string[] = [];

    await Promise.all(
      results.map(
        async ({
          meal,
          status,
          requestedQuantity,
          acceptedQuantity,
          reason,
        }) => {
          if (meal.cookId === customerId) {
            logger.info("customer cannot add own meal to cart", {
              customerId,
              mealId: meal.id,
            });
            reasons.push(errors.CANNOT_ORDER_OWN_MEAL(meal.mealName));
            return;
          }

          if (status === OrderabilityStatus.REJECTED) {
            logger.info("Skipping unorderable meal", {
              customerId,
              mealId: meal.id,
              reason,
            });
            reasons.push(reason!);
            return;
          }

          if (requestedQuantity > acceptedQuantity) {
            reasons.push(reason!);
          }
          const quantity = acceptedQuantity;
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

              const newCartItem = await CartItemEntity.upsertCartItem({
                cartId: cart.id,
                mealId: meal.id,
                cookId: meal.cookId,
                quantity,
              });

              logger.info(`Added meal to cart`, {
                mealId: meal.id,
                quantity,
                cartItemId: newCartItem?.id,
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
            const errorMessage =
              error instanceof Error ? error.message : String(error);
            logger.error(
              `error updating cart item mealId:${meal.id}, errorMessage:${errorMessage}`,
              error,
            );
          }
        },
      ),
    );

    return reasons;
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

export async function getCartItems(customerId: string) {
  await getUser(customerId);

  const { cartItems } = await getCustomerCartItems(customerId);
  const total = addMoney(
    "0",
    ...cartItems.map((item) => multiplyMoney(item.meal.price, item.quantity)),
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
