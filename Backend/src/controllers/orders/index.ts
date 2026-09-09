import moment from "moment";
import { RouteError } from "configs/errors";
import { AppDataSource } from "models/datasource";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { OrderEntity } from "models/orders/order.entity";
import { OrderStatus } from "models/orders/order.types";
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
import { getUser } from "controllers/auth/util_auth";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import {
  getCheckoutItems,
  reserveInventory,
  releaseInventory,
  prepareOrderDetails,
  checkStockAvailability,
  validateOrderPayment,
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
    throw new RouteError(errors.ORDER_NOT_FOUND, 404);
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
    throw new RouteError(errors.ORDER_NOT_FOUND, 404);
  }
  if (order.status !== OrderStatus.PENDING) {
    throw new RouteError(errors.ONLY_PENDING_CAN_BE_CANCELLED, 400);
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
 * PENDING orders whose deadline has passed without payment 
 * releases the stock reserveInventory held for them and marks them EXPIRED.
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

const PAYMENT_LEDGER_REASON = "order_payment";

/**
 * Pays a PENDING order out of the customer's wallet balance — a purely
 * internal wallet-to-escrow move, no provider/webhook involved.
 */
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
  const journal = await JournalEntity.createJournal(AppDataSource.manager, {
    eventType: EventType.PAYMENT,
  });

  const payment = await PaymentEntity.createPayment({
    orderId: order.id,
    walletId: customerWallet.id,
    amount: order.total,
    currency: order.currency,
    status: PaymentStatus.PENDING,
    journalId: journal.id,
  });

  const escrowWallet = await WalletEntity.getSystemWallet(
    WalletType.ESCROW,
    order.currency,
  );

  try {
    await AppDataSource.transaction(async (manager) => {
      const debited = await WalletEntity.debitBalanceIfSufficient(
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
          amount: -payment.amount,
          referenceId: payment.id,
          reason: PAYMENT_LEDGER_REASON,
        },
        {
          walletId: escrowWallet.id,
          journalId: journal.id,
          amount: payment.amount,
          referenceId: payment.id,
          reason: PAYMENT_LEDGER_REASON,
        },
      ]);

      await WalletEntity.creditBalance(
        manager,
        escrowWallet.id,
        payment.amount,
      );
    });

    await Promise.all([
      PaymentEntity.updatePayment(
        { id: payment.id },
        { status: PaymentStatus.SETTLED },
      ),
      OrderEntity.updateOrder({ id: order.id }, { status: OrderStatus.PAID }),
    ]);

    logger.info("order paid", { orderId: order.id, paymentId: payment.id });
    // TODO: notify customer + cook — no wallet-event notification path exists yet
  } catch (error) {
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
          errorMessage: error?.message
        },
      );
    }
    throw error;
  }
}
