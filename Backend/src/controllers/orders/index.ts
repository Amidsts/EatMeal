import moment from "moment";
import { In } from "typeorm";
import { InternalError, RouteError } from "configs/errors";
import { AppDataSource } from "models/datasource";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { OrderEntity } from "models/orders/order.entity";
import {
  CANCELLABLE_ORDER_STATUSES,
  OrderStatus,
} from "models/orders/order.types";
import { DeliveryOption } from "models/meal/types_meal_entity";
import { OrderItemEntity } from "models/order_items/order_item.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { PaymentEntity } from "models/payment/payment.entity";
import { PaymentStatus } from "models/payment/payment.types";
import { UserLocationEntity } from "models/userLocations/user_location.entity";
import { DeliveryEntity } from "models/delivery/delivery.entity";
import { DeliveryStatus } from "models/delivery/delivery.types";
import { getUser } from "controllers/auth/util_auth";
import createLogger, { ModuleType } from "utils/logger";
import { multiplyMoney } from "utils/money";
import { errors } from "utils/errors";
import {
  getCheckoutItems,
  reserveInventory,
  releaseInventory,
  prepareOrderDetails,
  checkStockAvailability,
  validateOrderPayment,
  canCancelOrder,
  verifyOrderIsPreparable,
} from "./util_order";
import {
  createOrderHold,
  getOrderHold,
  isHoldPosted,
  refundOrderHold,
  resolveOrderHoldToPayees,
} from "./orderHold";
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
    logger.info(errors.NOT_A_COOK(cook.fullName), { cookId });
    throw new RouteError(errors.NOT_A_COOK(cook.fullName), 400);
  }

  if (user.role !== UserRole.CUSTOMER) {
    logger.info(errors.NOT_A_CUSTOMER(user.fullName), { customerId });
    throw new RouteError(errors.NOT_A_CUSTOMER(user.fullName), 400);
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
        subTotal: multiplyMoney(item.meal.price, item.quantity),
      })),
    );

    await manager
      .getRepository(CartItemEntity)
      .delete(items.map((item) => item.id));

    logger.info("order created", { customerId, orderId: order.id });
    order = (await manager.getRepository(OrderEntity).findOne({
      where: { id: order.id },
      relations: { items: true },
    }))!;

    return order;
  });
}

export async function getOrders(
  customerId: string,
  count: number = 10,
): Promise<OrderEntity[]> {
  logger.info("fetching user orders", { customerId, count });
  await getUser(customerId);

  return OrderEntity.find({
    where: { customerId },
    order: { createdAt: "DESC" },
    relations: { items: true },
    take: count,
  });
}

export async function getOrder(
  customerId: string,
  orderId: string,
): Promise<OrderEntity> {
  await getUser(customerId);

  const order = await OrderEntity.findOne({
    where: { id: orderId, customerId },
    relations: { items: true },
  });
  if (!order) {
    throw new RouteError(errors.ORDER_NOT_FOUND, 404);
  }

  return order;
}

export async function releaseExpiredOrderInventory(): Promise<void> {
  let orders = await OrderEntity.getStuckPending();
  logger.info("expiring stuck orders", { count: orders.length });

  while (orders.length) {
    for (const order of orders) {
      const expired = await expirePendingOrder(order, OrderStatus.EXPIRED);
      if (!expired) {
        logger.info("order left PENDING before expiry, skipped", {
          orderId: order.id,
        });
      }
    }

    orders = await OrderEntity.getStuckPending();
  }
}

const STUCK_ORDER_PAYMENT_MINUTES = 10;

/**
 * Pays an order from the customer's balance:
 * claim PENDING -> PAYING, post the escrow hold (Dr customer · Cr base_ngn),
 * then mark PAID and create the delivery. Entries and status updates are
 * sequential; PAYING keeps the expiry job away while the hold is in flight
 * and the sweeper finishes or releases rows a crash leaves behind.
 */
export async function payOrder(
  customerId: string,
  orderId: string,
): Promise<void> {
  logger.info("paying order", { customerId, orderId });

  const order = await validateOrderPayment(customerId, orderId);
  if (!order) return;

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `wallet:pay:${customerId}`,
  );
  if (lockExists) {
    throw new RouteError(errors.ORDER_PAYMENT_IN_PROGRESS, 400);
  }

  try {
    const claimed = await OrderEntity.update(
      { id: order.id, status: OrderStatus.PENDING },
      { status: OrderStatus.PAYING },
    );
    if (claimed.affected !== 1) {
      throw new RouteError(errors.ORDER_NOT_AWAITING_PAYMENT, 400);
    }

    await settlePayment(order);
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

async function settlePayment(order: OrderEntity): Promise<void> {
  const payment = await getOrCreatePendingPayment(order);

  try {
    await createOrderHold(order);
    await finishOrderPayment(order, payment);
    logger.info("order paid", { orderId: order.id, paymentId: payment.id });
  } catch (error: any) {
    logger.error("order payment failed", {
      orderId: order.id,
      paymentId: payment.id,
      error: error.message,
    });

    const hold = await getOrderHold(order.id);
    if (hold && (await isHoldPosted(order, hold))) {
      // customer already debited: stay PAYING, the sweeper finishes it
      logger.error("order hold posted but payment not finished", {
        orderId: order.id,
        paymentId: payment.id,
      });
      return;
    }

    await releaseOrderPayment(order.id, payment.id, error?.message);
    throw error;
  }
}

async function getOrCreatePendingPayment(
  order: OrderEntity,
): Promise<PaymentEntity> {
  const existing = await PaymentEntity.getPayment({
    orderId: order.id,
    status: PaymentStatus.PENDING,
  });
  if (existing) return existing;

  return PaymentEntity.createPayment({
    orderId: order.id,
    walletId: null,
    amount: order.total,
    currency: order.currency,
    status: PaymentStatus.PENDING,
    journalId: null,
  });
}

/** Post-hold status writes: payment SETTLED, order PAID, delivery created. */
async function finishOrderPayment(
  order: OrderEntity,
  payment: PaymentEntity,
): Promise<void> {
  const [cookLocation, customerLocation] = await Promise.all([
    UserLocationEntity.getLocationByUserId(order.cookId),
    UserLocationEntity.getLocationByUserId(order.customerId),
  ]);

  await AppDataSource.transaction(async (manager) => {
    const orderPaid = await manager
      .getRepository(OrderEntity)
      .update(
        { id: order.id, status: OrderStatus.PAYING },
        { status: OrderStatus.PAID },
      );
    if (orderPaid.affected !== 1)
      throw new RouteError(errors.ORDER_NOT_AWAITING_PAYMENT, 400);

    await manager
      .getRepository(PaymentEntity)
      .update({ id: payment.id }, { status: PaymentStatus.SETTLED });

    await manager
      .createQueryBuilder()
      .insert()
      .into(DeliveryEntity)
      .values({
        orderId: order.id,
        cookId: order.cookId,
        customerId: order.customerId,
        status: DeliveryStatus.PENDING_DISPATCH,
        pickupLat: cookLocation?.latitude ?? null,
        pickupLng: cookLocation?.longitude ?? null,
        dropoffLat: customerLocation?.latitude ?? null,
        dropoffLng: customerLocation?.longitude ?? null,
        deliveryFee: order.deliveryFee,
      })
      .orIgnore()
      .execute();
  });
}

/** No money moved: payment FAILED, order back to PENDING for retry/expiry. */
async function releaseOrderPayment(
  orderId: string,
  paymentId: string,
  errorMessage?: string,
): Promise<void> {
  await PaymentEntity.updatePayment(
    { id: paymentId, status: PaymentStatus.PENDING },
    { status: PaymentStatus.FAILED, errorMessage },
  );
  await OrderEntity.update(
    { id: orderId, status: OrderStatus.PAYING },
    { status: OrderStatus.PENDING },
  );
}

/**
 * Recovers order money flows a crash left half-done:
 * - PAYING (stale): hold posted -> finish payment; else release to PENDING
 * - CANCELLED with a pending hold -> refund the customer
 * - DELIVERED with a pending hold -> pay cook and rider
 */
export async function sweepStuckOrderPayments(): Promise<void> {
  const paying = await OrderEntity.getStuckPaying(STUCK_ORDER_PAYMENT_MINUTES);
  for (const order of paying) {
    try {
      const hold = await getOrderHold(order.id);
      const payment = await getOrCreatePendingPayment(order);
      if (hold && (await isHoldPosted(order, hold))) {
        await finishOrderPayment(order, payment);
        logger.info("sweeper finished stuck order payment", {
          orderId: order.id,
        });
      } else {
        await releaseOrderPayment(order.id, payment.id, "sweeper: no hold");
        logger.info("sweeper released stuck order payment", {
          orderId: order.id,
        });
      }
    } catch (error: any) {
      logger.error("failed to recover stuck order payment", {
        orderId: order.id,
        error: error?.message,
      });
    }
  }

  const unsettled = await OrderEntity.getWithPendingHold([
    OrderStatus.CANCELLED,
    OrderStatus.DELIVERED,
  ]);
  for (const order of unsettled) {
    try {
      if (order.status === OrderStatus.CANCELLED) {
        await refundOrderHold(order);
      } else {
        const delivery = await DeliveryEntity.findOneBy({ orderId: order.id });
        await resolveOrderHoldToPayees(order, delivery!.assignedRiderId!);
      }
      logger.info("sweeper settled order hold", {
        orderId: order.id,
        status: order.status,
      });
    } catch (error: any) {
      logger.error("failed to settle order hold", {
        orderId: order.id,
        error: error?.message,
      });
    }
  }
}


export async function markOrderPreparing(
  cookId: string,
  orderId: string,
): Promise<OrderEntity> {
  logger.info("marking order preparing", { cookId, orderId });
  let order = await verifyOrderIsPreparable(cookId, orderId);
  if (order.status === OrderStatus.PREPARING) {
    return order;
  }

  await OrderEntity.update({ id: orderId }, { status: OrderStatus.PREPARING });
  order = (await OrderEntity.findOne({
    where: { id: orderId },
    relations: { items: true },
  })) as OrderEntity;
  return order;
}


/**
 * Cook cancels a paid order. Status changes commit first (so a rider can't
 * pick it up mid-refund), then the refund is posted (Dr base_ngn · Cr
 * customer). A crash in between leaves CANCELLED + pending hold for the sweeper.
 */
export async function cancelOrder(
  cookId: string,
  orderId: string,
): Promise<OrderEntity> {
  logger.info("cook cancelling order", { cookId, orderId });

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `order:cancel:${orderId}`,
  );
  if (lockExists) {
    throw new RouteError(errors.ORDER_CANCEL_IN_PROGRESS, 400);
  }

  try {
    const order = await OrderEntity.findOne({
      where: { id: orderId },
      relations: { items: true },
    });
    const delivery = await DeliveryEntity.findOneBy({ orderId });

    const cancancel = canCancelOrder(order, delivery, cookId);
    if (!cancancel) {
      // already CANCELLED: make sure the refund went through
      await refundOrderHold(order!);
      return order!;
    }

    const payment = await PaymentEntity.getPayment({
      orderId,
      status: PaymentStatus.SETTLED,
    });
    if (!payment) {
      throw new RouteError(errors.ORDER_MISSING_SETTLED_PAYMENT(orderId));
    }
    const hold = await getOrderHold(orderId);
    if (!hold) {
      throw new InternalError(errors.ORDER_HOLD_MISSING(orderId));
    }

    const cancelled = await AppDataSource.transaction(async (manager) => {
      const deliveryCancelled = await manager
        .getRepository(DeliveryEntity)
        .update(
          { orderId, status: DeliveryStatus.PENDING_DISPATCH },
          { status: DeliveryStatus.CANCELLED },
        );
      if (deliveryCancelled.affected === 0) return false;

      const orderCancelled = await manager.getRepository(OrderEntity).update(
        {
          id: orderId,
          cookId,
          status: In(CANCELLABLE_ORDER_STATUSES),
        },
        { status: OrderStatus.CANCELLED },
      );
      if (orderCancelled.affected === 0) {
        throw new RouteError(errors.ORDER_STATUS_NOT_ALLOWED("cancel"), 400);
      }

      await manager
        .getRepository(PaymentEntity)
        .update(
          { id: payment.id, status: PaymentStatus.SETTLED },
          { status: PaymentStatus.REFUNDED },
        );

      await releaseInventory(
        order!.items.map((item) => ({
          mealId: item.mealId,
          quantity: item.quantity,
        })),
        manager,
      );
      return true;
    });

    if (cancelled) {
      try {
        await refundOrderHold(order!);
      } catch (error: any) {
        logger.error("critical: order cancelled but refund not posted", {
          orderId,
          error: error?.message,
        });
        throw error;
      }
      logger.info("order cancelled and refunded", {
        orderId,
        paymentId: payment.id,
      });
    }

    return (await OrderEntity.findOne({
      where: { id: orderId },
      relations: { items: true },
    }))!;
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

async function expirePendingOrder(
  order: OrderEntity,
  status: OrderStatus.CANCELLED | OrderStatus.EXPIRED,
): Promise<boolean> {
  return AppDataSource.transaction(async (manager) => {
    const result = await manager
      .getRepository(OrderEntity)
      .update({ id: order.id, status: OrderStatus.PENDING }, { status });
    if (result.affected !== 1) return false;

    await releaseInventory(
      order.items.map((item) => ({
        mealId: item.mealId,
        quantity: item.quantity,
      })),
      manager,
    );
    return true;
  });
}
