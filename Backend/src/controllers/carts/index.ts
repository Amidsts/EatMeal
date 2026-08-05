import { InternalError, RouteError } from "configs/errors";
import { MealEntity } from "models/meal/meal.entity";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { CartItem } from "./carts_types";
import { getUser } from "controllers/auth/util_auth";
import {
  getCustomerCartItem,
  getCustomerCartItems,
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

  const meals = await verifyMealIsOrderable(items.map((item) => item.mealId));
  const { cart, cartItems } = await getCustomerCartItems(customerId);

  await Promise.all(
    items.map(async (item) => {
      const meal = meals.find((m) => m.id === item.mealId);

      if (!meal) {
        logger.info("Skipping unorderable meal", {
          customerId,
          mealId: item.mealId,
        });
        return;
      }

      const cartItem = cartItems.find((ci) => ci.mealId === meal.id);

      try {
        if (!cartItem) {
          if (item.quantity <= 0) {
            logger.info("Meal not in cart", {
              customerId,
              mealId: item.mealId,
              providedQuantity: item.quantity,
              availableQuantity: meal.remainingOrders,
            });

            return;
          }

          const newCartItem = await CartItemEntity.createCartItem({
            cartId: cart.id,
            mealId: meal.id,
            cookId: meal.cookId,
            quantity: item.quantity,
            unitPrice: meal.price,
            availableDate: meal.availableDate,
          });

          logger.info(`Added meal to cart`, {
            mealId: item.mealId,
            quantity: item.quantity,
            newCartItem,
          });
          return;
        }

        if (item.quantity <= 0) {
          await CartItemEntity.deleteCartItem({ id: cartItem.id });
          logger.info(`Removed meal from cart`, { mealId: item.mealId });
          return;
        }

        //add/update items that are out of stock anyway
        await CartItemEntity.updateCartItem(
          { id: cartItem.id },
          { quantity: item.quantity },
        );
        logger.info(`Updated quantity for meal in cart`, {
          mealId: item.mealId,
          quantity: item.quantity,
        });
        return;
      } catch (error) {
        logger.error(
          `error updating cart item mealId:${item.mealId}, errorMessage:${error.message}`,
          error,
        );
      }
    }),
  );
}

export async function getCartItems(customerId: string) {
  await getUser(customerId);

  const { cartItems } = await getCustomerCartItems(customerId);
  const total = cartItems.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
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
