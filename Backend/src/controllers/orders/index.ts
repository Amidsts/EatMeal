import moment from "moment";
import { RouteError } from "configs/errors";
import { AppDataSource } from "models/datasource";
import { OrderEntity } from "models/orders/order.entity";
import { OrderStatus } from "models/orders/order.types";
import { DeliveryOption } from "models/meal/types_meal_entity";
import { OrderItemEntity } from "models/order_items/order_item.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { getUser } from "controllers/auth/util_auth";
import createLogger, { ModuleType } from "utils/logger";
import {
  getCheckoutItems,
  reserveInventory,
  releaseInventory,
  prepareOrderDetails,
  checkStockAvailability,
} from "./util_order";
import { UserRole } from "controllers/users/types_users";

const logger = createLogger(ModuleType.Controller, "ORDERS");

export async function createOrder({
  customerId,
  cartId,
  cookId,
  deliveryOption,
  deliveryAddress,
}: {
  customerId: string;
  cartId: string;
  cookId: string;
  deliveryOption?: DeliveryOption;
  deliveryAddress?: string;
}): Promise<OrderEntity> {
  logger.info("creating order", { customerId, cartId, cookId, deliveryOption });
  const [user, cook] = await Promise.all([
    getUser(customerId),
    getUser(cookId),
  ]);

  if (cook.role !== UserRole.COOK) {
    logger.info(`${cook.fullName} is not a cook`, { cookId });
    throw new RouteError(`${cook.fullName} is not a cook`, 400);
  }

  if (user.role !== UserRole.CUSTOMER) {
    logger.info(`${user.fullName} is not a customer`, { customerId });
    throw new RouteError(`${user.fullName} is not a customer`, 400);
  }

  const items = await getCheckoutItems(customerId, cartId, cookId);
  await checkStockAvailability(items);

  const {
    deliveryOption: delivery_option,
    deliveryAddress: delivery_address,
    deliveryFee,
    subTotal,
    serviceFee,
    total,
  } = await prepareOrderDetails({
    customerId,
    cartItems: items,
    deliveryOption,
    deliveryAddress,
  });

  return AppDataSource.transaction(async (manager) => {
    // reserve stock, so any failure rollback the reservation
    await reserveInventory(manager, items);

    let order: OrderEntity = await manager.getRepository(OrderEntity).save({
      customerId,
      cookId,
      status: OrderStatus.PENDING,
      deliveryOption: delivery_option,
      deliveryFee,
      serviceFee,
      deliveryAddress: delivery_address,
      subTotal,
      total,
      deadline: moment().add(15, "minutes").toDate(),
    });

    await manager.getRepository(OrderItemEntity).save(
      items.map((item) => ({
        orderId: order.id,
        mealId: item.mealId,
        productName: item.meal.mealName,
        unitPrice: item.meal.price,
        quantity: item.quantity,
        subTotal: item.meal.price * item.quantity,
      })),
    );

    // delete meals from cart
    // meals from other cooks remains in cart
    await manager
      .getRepository(CartItemEntity)
      .delete(items.map((item) => item.id));

    logger.info("order created", { customerId, orderId: order.id });
    order = (await manager.getRepository(OrderEntity).findOne({
      where: { id: order.id },
      relations: ["items"],
    })) as OrderEntity;

    return order;
  });
}

export async function getUserOrders(
  customerId: string,
  count: number = 10,
): Promise<OrderEntity[]> {
  logger.info("fetching user orders", { customerId, count });
  await getUser(customerId);

  return OrderEntity.getOrders({ customerId }, count);
}

export async function getOrder(
  customerId: string,
  orderId: string,
): Promise<OrderEntity> {
  await getUser(customerId);

  const order = await OrderEntity.getOrder({ id: orderId, customerId });
  if (!order) {
    throw new RouteError("Order not found", 404);
  }

  return order;
}

export async function cancelOrder(
  customerId: string,
  orderId: string,
): Promise<OrderEntity> {
  logger.info("cancelling order", { customerId, orderId });

  const order = await OrderEntity.getOrder({ id: orderId, customerId });
  if (!order) {
    throw new RouteError("Order not found", 404);
  }
  if (order.status !== OrderStatus.PENDING) {
    throw new RouteError("Only pending orders can be cancelled", 400);
  }

  await releaseInventory(
    order.items.map((item) => ({
      mealId: item.mealId,
      quantity: item.quantity,
    })),
  );

  const updated = await OrderEntity.updateOrder(
    { id: order.id },
    { status: OrderStatus.CANCELLED },
  );

  logger.info("order cancelled", { customerId, orderId });
  return updated as OrderEntity;
}

/**
 * PENDING orders whose deadline has passed without payment — releases the
 * stock reserveInventory held for them and marks them EXPIRED. Reads in
 * batches of 10 so a large backlog doesn't get pulled into memory at once.
 * Not wired to a scheduler yet — call this from a cron/periodic-job runner
 * once one exists in this codebase (same as the wallet-funding sweeper).
 */
export async function releaseExpiredOrderInventory(): Promise<void> {
  let orders = await OrderEntity.getStuckPending();
  logger.info("expiring stuck orders", { count: orders.length });

  while (orders.length) {
    for (const order of orders) {
      await releaseInventory(
        order.items.map((item) => ({
          mealId: item.mealId,
          quantity: item.quantity,
        })),
      );

      await OrderEntity.updateOrder(
        { id: order.id },
        { status: OrderStatus.EXPIRED },
      );
    }

    orders = await OrderEntity.getStuckPending();
  }
}
