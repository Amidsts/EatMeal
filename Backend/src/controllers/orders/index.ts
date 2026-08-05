import { RouteError } from "configs/errors";
import {
  getCustomerCartItems,
  addMealItemToCart,
} from "controllers/carts/util_cart";
import { CartItem } from "controllers/carts/carts_types";
import { MealEntity } from "models/meal/meal.entity";
import { OrderEntity } from "models/orders/order.entity";
import { OrderStatus } from "models/orders/order.types";
import { OrderItemEntity } from "models/order_items/order_item.entity";
import { getUser } from "controllers/auth/util_auth";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "ORDERS");

export async function createOrderFromCart(userId: string) {
  logger.info("creating order from cart", { userId });
  await getUser(userId);

  const cart = (await getCustomerCartItems(userId)) as CartItem[];
  if (!cart.length) {
    throw new RouteError("Cart is empty", 400);
  }

  const createdItems: OrderItemEntity[] = [];

  for (const cartItem of cart) {
    const meal = await MealEntity.getMeal({ id: cartItem.mealId });
    if (!meal) {
      throw new RouteError(`Meal not found: ${cartItem.mealId}`, 404);
    }
    if (meal.remainingOrders < cartItem.quantity) {
      throw new RouteError(`Not enough stock for: ${meal.mealName}`, 400);
    }

    const order = await OrderEntity.createOrder({
      mealId: meal.id,
      quantity: cartItem.quantity,
      unitPrice: meal.price,
    });

    const deliveryFee =
      meal.deliveryOption === "delivery" ? meal.deliveryFee : 0;
    const totalAmount = meal.price * cartItem.quantity + deliveryFee;

    const orderItem = await OrderItemEntity.createOrderItem({
      userId,
      cookId: meal.cookId,
      orderId: order.id,      totalAmount,
    });

    await MealEntity.updateMeal(
      { id: meal.id },
      { remainingOrders: meal.remainingOrders - cartItem.quantity },
    );

    createdItems.push(orderItem);
  }

  await addMealItemToCart({ customerId: userId, cartItems: [] });

  logger.info("orders created from cart", {
    userId,
    count: createdItems.length,
  });
  return createdItems;
}

export async function getUserOrders(userId: string, count: number = 10) {
  logger.info("fetching user orders", { userId, count });
  await getUser(userId);

  return OrderItemEntity.find({
    where: { userId },
    order: { createdAt: "DESC" },
    take: count,
    relations: ["order"],
  });
}

export async function cancelOrder(userId: string, orderItemId: string) {
  logger.info("cancelling order", { userId, orderItemId });

  const orderItem = await OrderItemEntity.getOrderItem({
    id: orderItemId,
    userId,
  });
  if (!orderItem) {
    throw new RouteError("Order not found", 404);
  }

  const order = await OrderEntity.getOrder({ id: orderItem.orderId });
  if (!order) {
    throw new RouteError("Order not found", 404);
  }
  if (order.status !== OrderStatus.PENDING) {
    throw new RouteError("Only pending orders can be cancelled", 400);
  }

  const meal = await MealEntity.getMeal({ id: order.mealId });
  if (meal) {
    await MealEntity.updateMeal(
      { id: meal.id },
      { remainingOrders: meal.remainingOrders + order.quantity },
    );
  }

  const updated = await OrderEntity.updateOrder(
    { id: order.id },
    { status: OrderStatus.CANCELLED },
  );

  logger.info("order cancelled", { userId, orderItemId });
  return updated;
}
