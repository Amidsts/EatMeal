import { EntityManager } from "typeorm";
import { RouteError } from "configs/errors";
import { AppDataSource } from "models/datasource";
import { errors } from "utils/errors";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { MealEntity } from "models/meal/meal.entity";
import { DeliveryOption } from "models/meal/types_meal_entity";
import { UserLocationEntity } from "models/userLocations/user_location.entity";
import { OrderEntity } from "models/orders/order.entity";
import {
  CANCELLABLE_ORDER_STATUSES,
  OrderStatus,
} from "models/orders/order.types";
import { PaymentEntity } from "models/payment/payment.entity";
import { PaymentStatus } from "models/payment/payment.types";
import { WalletEntity } from "models/wallet/wallet.entity";
import { WalletType } from "models/wallet/wallet.types";
import { getUser } from "controllers/auth/util_auth";
import { UserRole } from "controllers/users/types_users";
import createLogger, { ModuleType } from "utils/logger";
import {
  addMoney,
  compareMoney,
  multiplyMoney,
  percentOfMoney,
  toMoney,
} from "utils/money";
import { verifyMealIsOrderable } from "controllers/carts/util_cart";
import { OrderabilityStatus } from "controllers/carts/carts_types";

import { DeliveryEntity } from "models/delivery/delivery.entity";
import { DeliveryStatus } from "models/delivery/delivery.types";
import { FlagKeys } from "controllers/featureFlag/flagKeys";
import { getArrayFlag } from "controllers/featureFlag";

const logger = createLogger(ModuleType.Util, "ORDERS");

const SERVICE_FEE_PERCENT = 10;
// TODO: replace with a real fee calculation (distance/weight/provider-based) once delivery is live.
const FIXED_DELIVERY_FEE = toMoney(500);

export function resolveDeliveryFee(deliveryOption: DeliveryOption): string {
  return FIXED_DELIVERY_FEE;
}

export async function getCheckoutItems(
  customerId: string,
  cartId: string,
  cookId: string,
): Promise<CartItemEntity[]> {
  const cart = await CartEntity.getOrCreateCart(customerId);
  if (cart.id !== cartId) {
    logger.info("cart does not belong to customer", { customerId, cartId });
    throw new RouteError("Cart not found", 404);
  }

  const items = await CartItemEntity.getItemsByParams({ cartId, cookId });
  if (!items.length) {
    throw new RouteError("No items found for this cook in your cart", 400);
  }

  return items;
}

export async function reserveInventory(
  manager: EntityManager,
  items: CartItemEntity[],
): Promise<void> {
  const failures: string[] = [];
  const ordered = [...items].sort((a, b) => a.mealId.localeCompare(b.mealId));
  for (const item of ordered) {
    const meal = item.meal;
    if (!meal) {
      failures.push(`Meal no longer exists: ${item.mealId}`);
      continue;
    }

    const result = await manager
      .createQueryBuilder()
      .update(MealEntity)
      .set({
        remainingOrders: () => `remaining_orders - ${item.quantity}`,
      })
      .where("id = :id", { id: meal.id })
      .andWhere("remaining_orders >= :quantity", { quantity: item.quantity })
      .execute();

    if (result.affected !== 1) {
      failures.push(
        `Not enough stock for ${meal.mealName}. Only ${meal.remainingOrders} left.`,
      );
    }
  }

  if (failures.length) {
    throw new RouteError(failures.join("\n"), 400);
  }
}

export async function releaseInventory(
  items: { mealId: string; quantity: number }[],
  manager: EntityManager = AppDataSource.manager,
): Promise<void> {
  const ordered = [...items].sort((a, b) => a.mealId.localeCompare(b.mealId));
  for (const item of ordered) {
    await manager
      .createQueryBuilder()
      .update(MealEntity)
      .set({
        remainingOrders: () => `remaining_orders + ${item.quantity}`,
      })
      .where("id = :id", { id: item.mealId })
      .execute();
  }
}

export function computeOrderTotals(
  items: CartItemEntity[],
  deliveryFee: string,
) {
  const subTotal = addMoney(
    "0",
    ...items.map((item) => multiplyMoney(item.meal.price, item.quantity)),
  );
  const serviceFee = percentOfMoney(subTotal, SERVICE_FEE_PERCENT, 2);
  const total = addMoney(subTotal, serviceFee, deliveryFee);
  if (compareMoney(subTotal, "0") <= 0) {
    throw new RouteError(errors.INVALID_ORDER_AMOUNT, 400);
  }

  return { subTotal, serviceFee, total };
}

/** Returns the saved address, falling back to the saved location's locality fields. */
export async function getDefaultDeliveryAddress(
  customerId: string,
): Promise<string | null> {
  const location = await UserLocationEntity.getLocationByUserId(customerId);
  if (!location) return null;

  if (location.address) return location.address;

  return [location.city, location.state, location.country]
    .filter(Boolean)
    .join(", ");
}

export async function prepareOrderDetails({
  customerId,
  cartItems,
  deliveryOption,
  deliveryAddress,
}: {
  customerId: string;
  cartItems: CartItemEntity[];
  deliveryOption?: DeliveryOption;
  deliveryAddress?: string;
}): Promise<{
  deliveryOption: DeliveryOption;
  deliveryAddress: string;
  deliveryFee: string;
  subTotal: string;
  serviceFee: string;
  total: string;
}> {
  const resolvedDeliveryOption = deliveryOption ?? DeliveryOption.DELIVERY;
  const resolvedAddress =
    (await getDefaultDeliveryAddress(customerId)) ?? deliveryAddress;
  if (!resolvedAddress) {
    throw new RouteError("Please provide a delivery address.", 400);
  }

  const deliveryFee = resolveDeliveryFee(resolvedDeliveryOption);
  const { subTotal, serviceFee, total } = computeOrderTotals(
    cartItems,
    deliveryFee,
  );

  return {
    deliveryOption: resolvedDeliveryOption,
    deliveryAddress: resolvedAddress,
    deliveryFee,
    subTotal,
    serviceFee,
    total,
  };
}

export async function checkStockAvailability(items: CartItemEntity[]) {
  const results = await verifyMealIsOrderable(items);

  const reasons: string[] = [];
  for (const result of results) {
    if (result.status !== OrderabilityStatus.ACCEPTED) {
      reasons.push(result?.reason as string);
    }
  }
  if (reasons.length) {
    logger.info("stock availability check failed", { items, reasons });
    throw new RouteError(reasons.join("\n"), 400);
  }
}

/**
 * Validates a payOrder request: caller is a customer, the order is theirs
 * and still payable, and their wallet can cover it. Returns `null` if the
 * order is already SETTLED (payOrder should no-op in that case), otherwise
 * the resolved order + wallet for settlePayment to use.
 */
export async function validateOrderPayment(
  customerId: string,
  orderId: string,
): Promise<{ order: OrderEntity; customerWallet: WalletEntity } | null> {
  const user = await getUser(customerId);
  if (user.role !== UserRole.CUSTOMER) {
    throw new RouteError(errors.ONLY_CUSTOMERS_CAN_PAY_FOR_ORDER, 400);
  }

  const order = await OrderEntity.getOrder({ id: orderId, customerId });
  if (!order) {
    throw new RouteError(errors.ORDER_NOT_FOUND, 404);
  }
  if (order.status !== OrderStatus.PENDING) {
    throw new RouteError(errors.ORDER_NOT_AWAITING_PAYMENT, 400);
  }
  if (order.deadline < new Date()) {
    throw new RouteError(errors.ORDER_PAYMENT_WINDOW_EXPIRED, 400);
  }

  if (compareMoney(order.total, "0") <= 0) {
    throw new RouteError(errors.INVALID_ORDER_AMOUNT, 400);
  }

  const payments = await PaymentEntity.getPayments({ orderId });
  if (payments.length) {
    const settledPayment = payments.find(
      (payment) => payment.status === PaymentStatus.SETTLED,
    );
    if (settledPayment) return null;
  }

  const customerWallet = await WalletEntity.getWallet({
    userId: customerId,
    type: WalletType.CUSTOMER,
  });
  if (
    !customerWallet ||
    compareMoney(customerWallet.balance, order.total) < 0
  ) {
    throw new RouteError(errors.INSUFFICIENT_WALLET_BALANCE, 400);
  }

  return { order, customerWallet };
}

export async function verifyOrderIsPreparable(
  cookId: string,
  orderId: string,
): Promise<OrderEntity> {
  const order = await OrderEntity.findOne({ where: { id: orderId } });
  if (!order) throw new RouteError(errors.ORDER_NOT_FOUND, 404);
  if (order.cookId !== cookId) {
    logger.info("order does not belong to cook", { cookId, orderId });
    throw new RouteError(errors.ORDER_NOT_OWNED_BY_COOK, 403);
  }

  if (order.status !== OrderStatus.PAID) {
    throw new RouteError(errors.ORDER_NOT_PREPARABLE, 400);
  }

  return order;
}

export async function validateOrderCancellation(
  userId: string,
  orderId: string,
): Promise<OrderEntity> {
  const order = await OrderEntity.getOrder({ id: orderId });
  if (!order) throw new RouteError(errors.ORDER_NOT_FOUND, 404);

  const usersAllowedToCancelOrder = await getArrayFlag<string>(
    FlagKeys.USERS_ALLOWED_TO_CANCEL_ORDER,
    [UserRole.CUSTOMER, UserRole.COOK],
  );
  if (!usersAllowedToCancelOrder.includes(userId)) {
    logger.info("order not cancellable by user", { userId, orderId });
    throw new RouteError(errors.USER_NOT_ALLOWED_TO_CANCEL_ORDER, 403);
  }

  if (order.status === OrderStatus.CANCELLED) return order;

  if (!CANCELLABLE_ORDER_STATUSES.includes(order.status)) {
    throw new RouteError(errors.ORDER_NOT_CANCELLABLE_BY_USER, 400);
  }
  const delivery = await DeliveryEntity.findOneBy({ orderId });
  if (delivery) {
    if (delivery.status !== DeliveryStatus.PENDING_DISPATCH) {
      throw new RouteError(errors.ORDER_ALREADY_IN_PROGRESS, 400);
    }
  }

  return order;
}
