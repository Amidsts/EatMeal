import { RouteError } from "configs/errors";
import { DeliveryEntity } from "models/delivery/delivery.entity";
import { DeliveryStatus } from "models/delivery/delivery.types";
import { DeliveryOfferEntity } from "models/deliveryOffer/delivery_offer.entity";
import { DeliveryOfferOutcome } from "models/deliveryOffer/delivery_offer.types";
import { OrderEntity } from "models/orders/order.entity";
import { OrderStatus } from "models/orders/order.types";
import { PendingBalanceEntity } from "models/pendingBalance/pending_balance.entity";
import { PendingBalanceStatus } from "models/pendingBalance/pending_balance.types";
import { WalletEntity } from "models/wallet/wallet.entity";
import createLogger, { ModuleType } from "utils/logger";
import { addMoney, compareMoney } from "utils/money";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "DELIVERY");

export function validateOrderReadyForDispatch(
  order: OrderEntity | null,
  cookId: string,
) {
  if (!order) throw new RouteError(errors.ORDER_NOT_FOUND, 404);

  if (order.status === OrderStatus.AWAITING_PICKUP) return;
  if (![OrderStatus.PAID, OrderStatus.PREPARING].includes(order.status)) {
    throw new RouteError(errors.ORDER_STATUS_NOT_ALLOWED("dispatch"), 400);
  }
  if (order.cookId !== cookId) {
    throw new RouteError(errors.ORDER_NOT_OWNED_BY_COOK);
  }
}

export function validateOfferBelongsToRider(
  offer: DeliveryOfferEntity | null,
  riderId: string,
): asserts offer is DeliveryOfferEntity {
  if (!offer || offer.riderId !== riderId) {
    throw new RouteError(errors.OFFER_NOT_FOUND, 404);
  }
}

export function validateOfferCanBeAccepted(offer: DeliveryOfferEntity): void {
  if (offer.outcome === DeliveryOfferOutcome.EXPIRED) {
    throw new RouteError(errors.OFFER_EXPIRED);
  }
  if (offer.outcome === DeliveryOfferOutcome.DECLINED) {
    throw new RouteError(errors.OFFER_DECLINED);
  }
}

export function validateDeliveryIsOffering(
  delivery: DeliveryEntity | null,
) {
  if (delivery?.status !== DeliveryStatus.OFFERING) {
    throw new RouteError(errors.UNABLE_TO_UPDATE_DELIVERY_OFFERING("offering"));
  }
}

export function validateDeliveryExists(
  delivery: DeliveryEntity | null,
) {
  if (!delivery) throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);
}

export function validateDeliveryTransition(
  delivery: DeliveryEntity,
  riderId: string,
  from: DeliveryStatus[],
  to: DeliveryStatus,
) {
  if (!delivery || delivery.assignedRiderId !== riderId) {
    throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);
  }

  if (delivery.status !== to && !from.includes(delivery.status)) {
    throw new RouteError(
      errors.DELIVERY_ILLEGAL_TRANSITION(delivery.status),
      400,
    );
  }
}

export function validateOrderExists(
  order: OrderEntity | null,
) {
  if (!order) throw new RouteError(errors.ORDER_NOT_FOUND);
}

type CompletionWalletSet = {
  escrowWallet: WalletEntity | null;
  revenueWallet: WalletEntity | null;
  cookWallet: WalletEntity | null;
  riderWallet: WalletEntity | null;
};

type AvailableCompletionWalletSet = {
  escrowWallet: WalletEntity;
  revenueWallet: WalletEntity;
  cookWallet: WalletEntity;
  riderWallet: WalletEntity;
};

export function validateCompletionWallets(
  wallets: CompletionWalletSet,
  deliveryId: string,
) {
  if (
    wallets.escrowWallet &&
    wallets.revenueWallet &&
    wallets.cookWallet &&
    wallets.riderWallet
  ) {
    return;
  }

  logger.error("critical: wallet missing at delivery completion", {
    deliveryId,
    escrow: !!wallets.escrowWallet,
    revenue: !!wallets.revenueWallet,
    cook: !!wallets.cookWallet,
    rider: !!wallets.riderWallet,
  });
  throw new RouteError(errors.EARNING_WALLET_MISSING, 400);
}

export function validateEscrowHold(
  pendingBalance: PendingBalanceEntity | null,
  order: OrderEntity,
  deliveryId: string,
) {
  if (
    pendingBalance &&
    pendingBalance.status === PendingBalanceStatus.HELD &&
    compareMoney(pendingBalance.amount, order.total) === 0 &&
    compareMoney(
      addMoney(order.subTotal, order.deliveryFee, order.serviceFee),
      order.total,
    ) === 0
  ) {
    return;
  }

  logger.error("critical: escrow mismatch at delivery completion", {
    deliveryId,
    orderId: order.id,
    pendingBalanceStatus: pendingBalance?.status,
  });
  throw new RouteError(errors.DELIVERY_ESCROW_MISMATCH, 400);
}
