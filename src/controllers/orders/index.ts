// import moment from "moment";
import { In } from "typeorm";
import { InternalError, RouteError } from "configs/errors";
import { AppDataSource } from "models/datasource";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { OrderEntity } from "models/orders/order.entity";
import {
  CANCELLABLE_ORDER_STATUSES,
  OrderStatus,
} from "models/orders/order.types";
import { DeliveryOption } from "models/orders/order.types";
import { OrderItemEntity } from "models/order_items/order_item.entity";
// import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { LatLng } from "controllers/addresses/types_addresses";
import { DeliveryEntity } from "models/delivery/delivery.entity";
import { DeliveryStatus } from "models/delivery/delivery.types";
import { getUser } from "controllers/auth/util_auth";
import createLogger, { ModuleType } from "utils/logger";
// import { multiplyMoney } from "utils/money";
import { errors } from "utils/errors";
import {
//   getCheckoutItems,
//   reserveInventory,
//   releaseInventory,
//   prepareOrderDetails,
//   checkStockAvailability,
  validateOrderPayment,
  canCancelOrder,
  verifyOrderIsPreparable,
} from "./util_order";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { PendingFundEntity } from "models/pendingFund/pending_fund.entity";
import {
  PendingFundReferenceType,
  PendingFundStatus,
} from "models/pendingFund/pending_fund.types";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { getBaseUserId, ReferenceType } from "models/ledgerEntries/type";
import {
  getOrderPendingFund,
  hasLedgerEnteries,
  refundOrderPendingFund,
} from "./orderPendingFund";

const logger = createLogger(ModuleType.Controller, "ORDERS");

// export async function createOrder({
//   customerId,
//   cartId,
//   cookId,
//   deliveryOption,
//   deliveryAddress,
// }: {
//   customerId: string;
//   cartId: string;
//   cookId: string;
//   deliveryOption?: DeliveryOption;
//   deliveryAddress?: string;
// }): Promise<OrderEntity> {
//   logger.info("creating order", { customerId, cartId, cookId, deliveryOption });
//   const [user, cook] = await Promise.all([
//     getUser(customerId),
//     getUser(cookId),
//   ]);
//
//   if (cook.role !== UserRole.COOK || cook.status !== UserStatus.ACTIVE) {
//     logger.info(errors.NOT_A_COOK(cook.firstName), { cookId, status: cook.status });
//     throw new RouteError({ message: errors.NOT_A_COOK(cook.firstName) }, 400);
//   }
//
//   if (user.role !== UserRole.CUSTOMER) {
//     logger.info(errors.NOT_A_CUSTOMER(user.firstName), { customerId });
//     throw new RouteError({ message: errors.NOT_A_CUSTOMER(user.firstName) }, 400);
//   }
//
//   const { acquiredRedlock, lockExists } = await acquireRedlock(
//     `cart:update:${customerId}`,
//   );
//   if (lockExists) {
//     throw new RouteError({ message: errors.ORDER_CREATE_IN_PROGRESS }, 409);
//   }
//
//   try {
//     const items = await getCheckoutItems(customerId, cartId, cookId);
//     await checkStockAvailability(items);
//
//     const {
//       deliveryOption: delivery_option,
//       deliveryAddress: delivery_address,
//       deliveryFee,
//       subTotal,
//       serviceFee,
//       total,
//     } = await prepareOrderDetails({
//       customerId,
//       cartItems: items,
//       deliveryOption,
//       deliveryAddress,
//     });
//
//     return AppDataSource.transaction(async (manager) => {
//       await reserveInventory(manager, items);
//
//       let order: OrderEntity = await manager.getRepository(OrderEntity).save({
//         customerId,
//         cookId,
//         deliveryOption: delivery_option,
//         deliveryFee,
//         serviceFee,
//         deliveryAddress: delivery_address,
//         subTotal,
//         total,
//         deadline: moment().add(15, "minutes").toDate(),
//       });
//
//       await manager.getRepository(OrderItemEntity).save(
//         items.map((item) => ({
//           orderId: order.id,
//           mealId: item.mealId,
//           productName: item.meal.mealName,
//           unitPrice: item.meal.price,
//           quantity: item.quantity,
//           subTotal: multiplyMoney(item.meal.price, item.quantity),
//         })),
//       );
//
//       await manager
//         .getRepository(CartItemEntity)
//         .delete(items.map((item) => item.id));
//
//       logger.info("order created", { customerId, orderId: order.id });
//       order = (await manager.getRepository(OrderEntity).findOne({
//         where: { id: order.id },
//         relations: { items: true },
//       }))!;
//
//       return order;
//     });
//   } finally {
//     await releaseRedlock(acquiredRedlock);
//   }
// }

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
    throw new RouteError({ message: errors.ORDER_NOT_FOUND }, 404);
  }

  return order;
}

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
    throw new RouteError({ message: errors.ORDER_PAYMENT_IN_PROGRESS }, 400);
  }

  try {
    const claimed = await OrderEntity.update(
      { id: order.id, status: OrderStatus.PENDING },
      { status: OrderStatus.PAYING },
    );
    if (claimed.affected !== 1) {
      throw new RouteError({ message: errors.ORDER_NOT_AWAITING_PAYMENT }, 400);
    }

    await settlePayment(order);
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

async function settlePayment(order: OrderEntity): Promise<void> {
  try {
    // TODO(kyc): repoint to addresses — getCookPickupPoint read cook_profiles.pickup_location
    // const cookLocation = await getCookPickupPoint(order.cookId);
    const cookLocation: LatLng | null = null;
    // TODO: default address was removed; resolve the customer's drop-off point
    // once orders carry an address. Delivery dropoff coords are null until then.
    const customerLocation: LatLng | null = null;

    await AppDataSource.transaction(async (manager) => {
      await manager
        .createQueryBuilder()
        .insert()
        .into(PendingFundEntity)
        .values({
          amount: order.total,
          currency: order.currency,
          referenceType: PendingFundReferenceType.ORDER,
          referenceId: order.id,
        })
        .orIgnore()
        .execute();

      const pendingFund = await manager.findOneByOrFail(PendingFundEntity, {
        referenceType: PendingFundReferenceType.ORDER,
        referenceId: order.id,
      });

      const ledgerEntriesExists = await hasLedgerEnteries(order, pendingFund);
      if (!ledgerEntriesExists) {
        await LedgerEntriesEntity.writeDoubleLedgerEntries(
          {
            referenceType: ReferenceType.PENDING_FUND,
            referenceId: pendingFund.id,
            senderId: order.customerId,
            recipientId: getBaseUserId(order.currency),
            currency: order.currency,
            amount: order.total,
          },
          manager,
        );
      }

      const orderPaid = await manager
        .getRepository(OrderEntity)
        .update(
          { id: order.id, status: OrderStatus.PAYING },
          { status: OrderStatus.PAID },
        );
      if (orderPaid.affected !== 1)
        throw new RouteError({ message: errors.ORDER_NOT_AWAITING_PAYMENT }, 400);

      await manager
        .createQueryBuilder()
        .insert()
        .into(DeliveryEntity)
        .values({
          orderId: order.id,
          cookId: order.cookId,
          customerId: order.customerId,
          status: DeliveryStatus.PENDING_DISPATCH,
          pickupLat: cookLocation ? String(cookLocation.latitude) : null,
          pickupLng: cookLocation ? String(cookLocation.longitude) : null,
          dropoffLat: customerLocation ? String(customerLocation.latitude) : null,
          dropoffLng: customerLocation ? String(customerLocation.longitude) : null,
          deliveryFee: order.deliveryFee,
        })
        .orIgnore()
        .execute();
    });
    logger.info("order paid", { orderId: order.id });
  } catch (error: any) {
    logger.error("order payment failed", {
      orderId: order.id,
      error: error.message,
    });

    throw error;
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
 * Cook cancels a paid order, so a rider can't
 * pick it up mid-refund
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
    throw new RouteError({ message: errors.ORDER_CANCEL_IN_PROGRESS }, 400);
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
      await refundOrderPendingFund(order!);
      return order!;
    }

    const pendingFund = await getOrderPendingFund(orderId);
    if (!pendingFund || pendingFund.status !== PendingFundStatus.PENDING) {
      throw new InternalError(errors.ORDER_PENDING_FUND_MISSING(orderId));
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
        throw new RouteError({ message: errors.ORDER_STATUS_NOT_ALLOWED("cancel") }, 400);
      }

//       await releaseInventory(
//         order!.items.map((item) => ({
//           mealId: item.mealId,
//           quantity: item.quantity,
//         })),
//         manager,
//       );
      return true;
    });

    if (cancelled) {
      try {
        await refundOrderPendingFund(order!);
      } catch (error: any) {
        logger.error("critical: order cancelled but refund not posted", {
          orderId,
          error: error?.message,
        });
        throw error;
      }
      logger.info("order cancelled and refunded", {
        orderId,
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

export async function expirePendingOrder(
  order: OrderEntity,
  status: OrderStatus.CANCELLED | OrderStatus.EXPIRED,
): Promise<boolean> {
  return AppDataSource.transaction(async (manager) => {
    const result = await manager
      .getRepository(OrderEntity)
      .update({ id: order.id, status: OrderStatus.PENDING }, { status });
    if (result.affected !== 1) return false;

//     await releaseInventory(
//       order.items.map((item) => ({
//         mealId: item.mealId,
//         quantity: item.quantity,
//       })),
//       manager,
//     );
    return true;
  });
}
