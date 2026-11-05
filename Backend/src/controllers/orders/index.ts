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
import { WalletEntity } from "models/wallet/wallet.entity";
import { WalletType } from "models/wallet/wallet.types";
import { PaymentEntity } from "models/payment/payment.entity";
import { PaymentStatus } from "models/payment/payment.types";
import { JournalEntity } from "models/journal/journal.entity";
import { EventType } from "models/journal/journal.types";
import { LedgerEntity } from "models/ledger/ledger.entity";
import { UserLocationEntity } from "models/userLocations/user_location.entity";
import { PendingBalanceEntity } from "models/pendingBalance/pending_balance.entity";
import {
  PendingBalanceReason,
  PendingBalanceStatus,
} from "models/pendingBalance/pending_balance.types";
import { DeliveryEntity } from "models/delivery/delivery.entity";
import { DeliveryStatus } from "models/delivery/delivery.types";
import { getUser } from "controllers/auth/util_auth";
import createLogger, { ModuleType } from "utils/logger";
import { multiplyMoney, negateMoney } from "utils/money";
import { errors } from "utils/errors";
import {
  getCheckoutItems,
  reserveInventory,
  releaseInventory,
  prepareOrderDetails,
  checkStockAvailability,
  validateOrderPayment,
  canCancelOrder,
  refundOrderPayment,
  verifyOrderIsPreparable,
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

const PAYMENT_LEDGER_REASON = "order_payment";

export async function payOrder(
  customerId: string,
  orderId: string,
): Promise<void> {
  logger.info("paying order", { customerId, orderId });

  const validated = await validateOrderPayment(customerId, orderId);
  if (!validated) return;
  const { order, customerWallet } = validated;

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `wallet:pay:${customerWallet.id}`,
  );
  if (lockExists) {
    throw new Error(errors.WALLET_PAYMENT_LOCK_HELD(customerWallet.id));
  }

  try {
    await settlePayment({ order, customerWallet });
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}

async function settlePayment({
  order,
  customerWallet,
}: {
  order: OrderEntity;
  customerWallet: WalletEntity;
}): Promise<void> {
  const payment = await PaymentEntity.createPayment({
    orderId: order.id,
    walletId: customerWallet.id,
    amount: order.total,
    currency: order.currency,
    status: PaymentStatus.PENDING,
    journalId: null,
  });

  const [escrowWallet, cookLocation, customerLocation] = await Promise.all([
    WalletEntity.getSystemWallet(WalletType.ESCROW, order.currency),
    UserLocationEntity.getLocationByUserId(order.cookId),
    UserLocationEntity.getLocationByUserId(order.customerId),
  ]);

  try {
    await AppDataSource.transaction(async (manager) => {
      const journal = await JournalEntity.createJournal(manager, {
        eventType: EventType.PAYMENT,
      });

      const debited = await WalletEntity.debitBalance(
        manager,
        customerWallet.id,
        payment.amount,
      );
      if (!debited)
        throw new RouteError(errors.INSUFFICIENT_WALLET_BALANCE, 400);

      await LedgerEntity.createLedgerEntries(manager, [
        {
          walletId: customerWallet.id,
          journalId: journal.id,
          amount: negateMoney(payment.amount),
          referenceId: payment.id,
          reason: PAYMENT_LEDGER_REASON,
        },
        {
          walletId: escrowWallet!.id,
          journalId: journal.id,
          amount: payment.amount,
          referenceId: payment.id,
          reason: PAYMENT_LEDGER_REASON,
        },
      ]);

      const escrowCredited = await WalletEntity.creditBalance(
        manager,
        escrowWallet!.id,
        payment.amount,
      );
      if (!escrowCredited)
        throw new RouteError(errors.WALLET_NOT_FOUND(escrowWallet!.id), 400);

      await manager
        .getRepository(PaymentEntity)
        .update(
          { id: payment.id },
          { status: PaymentStatus.SETTLED, journalId: journal.id },
        );

      const orderPaid = await manager
        .getRepository(OrderEntity)
        .update(
          { id: order.id, status: OrderStatus.PENDING },
          { status: OrderStatus.PAID },
        );
      if (orderPaid.affected !== 1)
        throw new RouteError(errors.ORDER_NOT_AWAITING_PAYMENT, 400);

      await PendingBalanceEntity.insertData(manager, {
        walletId: escrowWallet!.id,
        referenceId: order.id,
        reason: PendingBalanceReason.ESCROW_HOLD,
        amount: payment.amount,
        status: PendingBalanceStatus.HELD,
      });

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

    logger.info("order paid", { orderId: order.id, paymentId: payment.id });
  } catch (error: any) {
    logger.error("order payment failed", {
      orderId: order.id,
      paymentId: payment.id,
      error: error.message,
    });

    const ledgerEntries = await LedgerEntity.getEntriesByReference(payment.id);
    if (!ledgerEntries.length) {
      await PaymentEntity.updatePayment(
        { id: payment.id },
        {
          status: PaymentStatus.FAILED,
          errorMessage: error?.message,
        },
      );
    }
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
      return order!;
    }

    const escrowWallet = await WalletEntity.getSystemWallet(
      WalletType.ESCROW,
      order!.currency,
    );
    if (!escrowWallet) {
      throw new RouteError(errors.ORDER_MISSING_SETTLED_PAYMENT(orderId));
    }

    const payment = await PaymentEntity.getPayment({
      orderId,
      status: PaymentStatus.SETTLED,
    });
    if (!payment) {
      throw new RouteError(errors.ORDER_MISSING_SETTLED_PAYMENT(orderId));
    }

    await AppDataSource.transaction(async (manager) => {
      const deliveryCancelled = await manager
        .getRepository(DeliveryEntity)
        .update(
          { orderId, status: DeliveryStatus.PENDING_DISPATCH },
          { status: DeliveryStatus.CANCELLED },
        );
      if (deliveryCancelled.affected === 0) return;

      const orderCancelled = await manager.getRepository(OrderEntity).update(
        {
          id: orderId,
          cookId,
          status: In(CANCELLABLE_ORDER_STATUSES),
        },
        { status: OrderStatus.CANCELLED },
      );
      if (orderCancelled.affected === 0) return;

      await refundOrderPayment(manager, {
        order: order!,
        payment,
        escrowWallet,
      });

      await releaseInventory(
        order!.items.map((item) => ({
          mealId: item.mealId,
          quantity: item.quantity,
        })),
        manager,
      );
    });

    logger.info("order cancelled and refunded", {
      orderId,
      paymentId: payment.id,
    });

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
