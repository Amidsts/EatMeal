import { In } from "typeorm";
import { InternalError, RouteError } from "configs/errors";
import { AppDataSource } from "models/datasource";
import { OrderEntity } from "models/orders/order.entity";
import { OrderStatus } from "models/orders/order.types";
import { DeliveryEntity } from "models/delivery/delivery.entity";
import { DeliveryStatus } from "models/delivery/delivery.types";
import { DeliveryOfferEntity } from "models/deliveryOffer/delivery_offer.entity";
import { DeliveryOfferOutcome } from "models/deliveryOffer/delivery_offer.types";
import { RiderAvailabilityEntity } from "models/riderAvailability/rider_availability.entity";
import { OutboxEntity } from "models/outbox/outbox.entity";
import { OutboxEventType, OutboxStatus } from "models/outbox/outbox.types";
import { PendingBalanceEntity } from "models/pendingBalance/pending_balance.entity";
import {
  PendingBalanceReason,
  PendingBalanceStatus,
} from "models/pendingBalance/pending_balance.types";
import { WalletEntity } from "models/wallet/wallet.entity";
import { WalletType } from "models/wallet/wallet.types";
import { JournalEntity } from "models/journal/journal.entity";
import { EventType } from "models/journal/journal.types";
import { LedgerEntity } from "models/ledger/ledger.entity";
import { enqueueDispatchOffer } from "workers/queues";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { negateMoney } from "utils/money";
import { assertEarningWalletExists, publishOutboxEvent } from "./util_delivery";
import {
  RiderDeliveryActionPayload,
  UpdateRiderAvailabilityPayload,
} from "./types_delivery";
import { getNumberFlag } from "controllers/featureFlag";
import { FlagKeys } from "controllers/featureFlag/flagKeys";
import { dispatchNextOffer } from "./dispatchCandidate";
import {
  validateCompletionWallets,
  validateDeliveryExists,
  validateDeliveryIsOffering,
  validateDeliveryTransition,
  validateEscrowHold,
  validateOfferBelongsToRider,
  validateOfferCanBeAccepted,
  validateOrderExists,
  validateOrderReadyForDispatch,
} from "./validation";

const logger = createLogger(ModuleType.Controller, "DELIVERY");

const DISBURSEMENT_LEDGER_REASON = "delivery_disbursement";

export async function markOrderReady(cookId: string, orderId: string) {
  logger.info("marking order ready for delivery", { cookId, orderId });

  const order = await OrderEntity.findOne({
    where: { id: orderId, cookId },
    relations: { items: true },
  });
  validateOrderReadyForDispatch(order, cookId);

  if (order!.status === OrderStatus.AWAITING_PICKUP) return order;

  await assertEarningWalletExists(cookId, WalletType.COOK, order!.currency);
  const delivery = await DeliveryEntity.findOneBy({ orderId });
  validateDeliveryExists(delivery);

  const outboxEvent = await AppDataSource.transaction(async (manager) => {
    const deliveryUpdated = await manager.getRepository(DeliveryEntity).update(
      {
        id: delivery!.id,
        status: DeliveryStatus.PENDING_DISPATCH,
      },
      { status: DeliveryStatus.OFFERING },
    );
    if (deliveryUpdated.affected !== 1) {
      throw new RouteError(
        errors.DELIVERY_ILLEGAL_TRANSITION(delivery!.status),
        400,
      );
    }

    const orderUpdated = await manager.getRepository(OrderEntity).update(
      {
        id: orderId,
        cookId,
        status: In([OrderStatus.PAID, OrderStatus.PREPARING]),
      },
      { status: OrderStatus.AWAITING_PICKUP },
    );
    if (!orderUpdated.affected)
      throw new InternalError("unable to update order status");

    return await manager.getRepository(OutboxEntity).save({
      eventType: OutboxEventType.DELIVERY_READY_FOR_DISPATCH,
      payload: { deliveryId: delivery!.id, orderId },
    });
  });

  await publishOutboxEvent(outboxEvent);

  logger.info("order ready, dispatch started", {
    orderId,
    deliveryId: delivery!.id,
  });
}

export async function updateRiderAvailability({
  riderId,
  online,
  latitude,
  longitude,
}: UpdateRiderAvailabilityPayload): Promise<RiderAvailabilityEntity> {
  if (online) await assertEarningWalletExists(riderId, WalletType.RIDER);

  return await RiderAvailabilityEntity.save({
    riderId,
    online,
    latitude: latitude.toFixed(6),
    longitude: longitude.toFixed(6),
  });
}

export async function expireOffer(offerId: string): Promise<void> {
  await AppDataSource.manager
    .createQueryBuilder()
    .update(DeliveryOfferEntity)
    .set({ outcome: DeliveryOfferOutcome.EXPIRED })
    .where("id = :offerId", { offerId })
    .andWhere("outcome = :pending", {
      pending: DeliveryOfferOutcome.PENDING,
    })
    .execute();

  const deliveryOffer = await DeliveryOfferEntity.findOneBy({ id: offerId });
  if (!deliveryOffer) return;
  if (
    deliveryOffer.outcome === DeliveryOfferOutcome.EXPIRED ||
    deliveryOffer.outcome === DeliveryOfferOutcome.DECLINED
  ) {
    await dispatchNextOffer(deliveryOffer.deliveryId, deliveryOffer.cycle);
  }
}

// export async function advanceAfterResolvedOffer(
//   offer: DeliveryOfferEntity,
// ): Promise<void> {
//   const delivery = await DeliveryEntity.findOneBy({
//     id: offer.deliveryId,
//   });

//   if (
//     !delivery ||
//     delivery.status !== DeliveryStatus.OFFERING ||
//     delivery.dispatchCycle !== offer.cycle
//   ) {
//     return;
//   }

//   await dispatchNextOffer(offer.deliveryId, offer.cycle);
// }

export async function getCurrentOffer(riderId: string): Promise<{
  offer: DeliveryOfferEntity | null;
  delivery: DeliveryEntity | null;
}> {
  const offer = await DeliveryOfferEntity.findOneBy({
    riderId,
    outcome: DeliveryOfferOutcome.PENDING,
  });
  if (!offer) return { offer: null, delivery: null };

  const delivery = (await DeliveryEntity.findOneBy({
    id: offer.deliveryId,
  }))

  return { offer, delivery };
}

export async function acceptOffer(
  riderId: string,
  offerId: string,
): Promise<DeliveryEntity | null> {
  logger.info("accepting offer", { riderId, offerId });

  const offer = await DeliveryOfferEntity.findOneBy({ id: offerId });
  validateOfferBelongsToRider(offer, riderId);
  validateOfferCanBeAccepted(offer);

  const delivery = await DeliveryEntity.findOneBy({
    id: offer.deliveryId,
  });

  validateDeliveryIsOffering(delivery);

  if (offer.outcome === DeliveryOfferOutcome.ACCEPTED) {
    return delivery;
  }
  await AppDataSource.transaction(async (manager) => {
    const updatedOffer = await manager
      .getRepository(DeliveryOfferEntity)
      .update({ id: offer.id }, { outcome: DeliveryOfferOutcome.ACCEPTED });
    if (!updatedOffer) {
      throw new RouteError(errors.UNABLE_TO_ACCEPT_OFFER, 400);
    }

    const claimed = await manager
      .getRepository(RiderAvailabilityEntity)
      .update({ riderId }, { activeDeliveryId: offer.deliveryId });
    if (!claimed) throw new RouteError(errors.RIDER_BUSY, 400);

    const assigned = await manager
      .getRepository(DeliveryEntity)
      .update(
        { id: offer.deliveryId },
        { status: DeliveryStatus.ASSIGNED, assignedRiderId: riderId },
      );
    if (!assigned) throw new RouteError(errors.OFFER_ALREADY_TAKEN, 400);

    await manager
      .getRepository(OrderEntity)
      .update({ id: delivery!.orderId }, { dispatcherId: riderId });
  });

  logger.info("offer accepted", {
    riderId,
    offerId,
    deliveryId: offer.deliveryId,
  });
  return DeliveryEntity.findOneBy({ id: offer.deliveryId });
}

export async function declineOffer(
  riderId: string,
  offerId: string,
): Promise<void> {
  logger.info("declining offer", { riderId, offerId });

  const offer = await DeliveryOfferEntity.findOneBy({ id: offerId });
  validateOfferBelongsToRider(offer, riderId);
  if (offer.outcome === DeliveryOfferOutcome.DECLINED) return;

  const declined = await DeliveryOfferEntity.update(
    { id: offerId },
    { outcome: DeliveryOfferOutcome.DECLINED },
  );
  if (!declined) {
    throw new RouteError(
      errors.UNABLE_TO_UPDATE_DELIVERY_OFFERING("decline"),
      400,
    );
  }

  try {
    await enqueueDispatchOffer({
      deliveryId: offer.deliveryId,
      jobId: `declined-${offerId}`,
      afterOfferId: offerId,
    });
  } catch (error: any) {
    logger.error("failed to enqueue dispatch after decline", {
      offerId,
      deliveryId: offer.deliveryId,
      error: error.message,
    });
  }
}

async function transitionDelivery({
  riderId,
  deliveryId,
  from,
  to,
  transition,
}: {
  riderId: string;
  deliveryId: string;
  from: DeliveryStatus[];
  to: DeliveryStatus;
  transition: () => Promise<boolean>;
}): Promise<DeliveryEntity> {
  let delivery = await DeliveryEntity.findOneBy({
    id: deliveryId,
  });
  validateDeliveryTransition(delivery!, riderId, from, to);

  if (delivery!.status === to) return delivery!;

  const transitioned = await transition();
  delivery = (await DeliveryEntity.findOneBy({
    id: deliveryId,
  })) as DeliveryEntity;

  if (!transitioned && delivery.status !== to) {
    throw new RouteError(
      errors.DELIVERY_ILLEGAL_TRANSITION(delivery.status),
      400,
    );
  }

  logger.info("delivery transitioned", { deliveryId, riderId, from, to });
  return delivery;
}

export async function markAtCook({
  riderId,
  deliveryId,
}: RiderDeliveryActionPayload): Promise<DeliveryEntity | null> {
  return transitionDelivery({
    riderId,
    deliveryId,
    from: [DeliveryStatus.ASSIGNED],
    to: DeliveryStatus.AT_COOK,
    transition: async () => {
      const updatedDelivery = await DeliveryEntity.update(
        { id: deliveryId, assignedRiderId: riderId },
        { status: DeliveryStatus.AT_COOK },
      );
      if (!updatedDelivery.affected) return false;
      return true;
    },
  });
}

export async function markPickedUp({
  riderId,
  deliveryId,
}: RiderDeliveryActionPayload): Promise<DeliveryEntity> {
  return transitionDelivery({
    riderId,
    deliveryId,
    from: [DeliveryStatus.AT_COOK, DeliveryStatus.ASSIGNED],
    to: DeliveryStatus.PICKED_UP,
    transition: async () => {
      const updatedDelivery = await DeliveryEntity.update(
        { id: deliveryId, assignedRiderId: riderId },
        { status: DeliveryStatus.PICKED_UP },
      );
      if (!updatedDelivery.affected) return false;

      const orderUpdated = await OrderEntity.update(
        { id: deliveryId, status: OrderStatus.AWAITING_PICKUP },
        { status: OrderStatus.COMMUTING },
      );
      if (orderUpdated.affected !== 1) {
        logger.error("order not awaiting pickup at pickup time", {
          deliveryId,
        });
        throw new RouteError("unable to update delivery", 400);
      }
      return true;
    },
  });
}

export async function completeDelivery({
  riderId,
  deliveryId,
}: RiderDeliveryActionPayload): Promise<DeliveryEntity | null> {
  logger.info("completing delivery", { riderId, deliveryId });

  const delivery = await DeliveryEntity.findOneBy({
    id: deliveryId,
    assignedRiderId: riderId,
  });
  validateDeliveryTransition(
    delivery!!,
    riderId,
    [DeliveryStatus.PICKED_UP],
    DeliveryStatus.COMPLETED,
  );
  if (delivery!!.status === DeliveryStatus.COMPLETED) return delivery;

  const order = await OrderEntity.findOne({
    where: { id: delivery!!.orderId },
  });
  validateOrderExists(order);

  const [
    escrowWalletResult,
    revenueWalletResult,
    cookWalletResult,
    riderWalletResult,
  ] = await Promise.all([
    WalletEntity.getSystemWallet(WalletType.ESCROW, order!.currency),
    WalletEntity.getSystemWallet(WalletType.REVENUE, order!.currency),
    WalletEntity.getWallet({
      userId: delivery!!.cookId,
      type: WalletType.COOK,
      currency: order!.currency,
    }),
    WalletEntity.getWallet({
      userId: riderId,
      type: WalletType.RIDER,
      currency: order!.currency,
    }),
  ]);

  const wallets = {
    escrowWallet: escrowWalletResult,
    revenueWallet: revenueWalletResult,
    cookWallet: cookWalletResult,
    riderWallet: riderWalletResult,
  };
  validateCompletionWallets(wallets, deliveryId);
  const { escrowWallet, revenueWallet, cookWallet, riderWallet } = wallets;

  const pendingBalance = await PendingBalanceEntity.findOneBy({
    walletId: escrowWallet!.id,
    referenceId: order!.id,
    reason: PendingBalanceReason.ESCROW_HOLD,
  });
  validateEscrowHold(pendingBalance, order!, deliveryId);

  // TODO: ensure escrow wallet has sufficient balance

  const outboxEvent = await AppDataSource.transaction(async (manager) => {
    const journal = await JournalEntity.save({
      eventType: EventType.DISBURSEMENT,
    });

    const escrowDebited = await WalletEntity.debitBalance(
      manager,
      escrowWallet!.id,
      order!.total,
    );
    if (!escrowDebited) {
      throw new InternalError(`escrow debit failed for delivery ${deliveryId}`);
    }

    const legs = [
      { walletId: escrowWallet!.id, amount: negateMoney(order!.total) },
      { walletId: cookWallet!.id, amount: order!.subTotal },
      { walletId: riderWallet!.id, amount: order!.deliveryFee },
      { walletId: revenueWallet!.id, amount: order!.serviceFee },
    ];
    await LedgerEntity.createLedgerEntries(
      manager,
      legs.map((leg) => ({
        ...leg,
        journalId: journal.id,
        referenceId: delivery!.id,
        reason: DISBURSEMENT_LEDGER_REASON,
      })),
    );

    for (const leg of legs.slice(1)) {
      const credited = await WalletEntity.creditBalance(
        manager,
        leg.walletId,
        leg.amount,
      );
      if (!credited)
        throw new Error(`credit failed for wallet ${leg.walletId}`);
    }

    await PendingBalanceEntity.insertData(manager, {
      walletId: cookWallet!.id,
      referenceId: delivery!.id,
      reason: PendingBalanceReason.COOK_EARNING_PENDING,
      amount: order!.subTotal,
      status: PendingBalanceStatus.HELD,
    });

    const escrowReleased = await PendingBalanceEntity.release(manager, {
      walletId: escrowWallet!.id,
      referenceId: order!.id,
      reason: PendingBalanceReason.ESCROW_HOLD,
    });
    if (!escrowReleased) {
      throw new Error(`escrow hold release failed for order ${order!.id}`);
    }

    const updatedDelivery = await manager
      .getRepository(DeliveryEntity)
      .update(
        { id: deliveryId, status: DeliveryStatus.PICKED_UP },
        { status: DeliveryStatus.COMPLETED, completedAt: new Date() },
      );
    if (!updatedDelivery) {
      throw new Error(`delivery ${deliveryId} changed under row lock`);
    }

    const orderDelivered = await manager
      .getRepository(OrderEntity)
      .update(
        { id: order!.id, status: OrderStatus.COMMUTING },
        { status: OrderStatus.DELIVERED, deliveredAt: new Date() },
      );
    if (orderDelivered.affected !== 1) {
      throw new Error(`order ${order!.id} not COMMUTING at delivery completion`);
    }

    await RiderAvailabilityEntity.releaseFromDelivery(
      manager,
      riderId,
      deliveryId,
    );

    return OutboxEntity.save({
      eventType: OutboxEventType.DELIVERY_COMPLETED,
      payload: { deliveryId, orderId: order!.id },
    });
  });

  if (outboxEvent) {
    await publishOutboxEvent(outboxEvent);
    logger.info("delivery completed", { deliveryId, riderId });
  }

  return DeliveryEntity.findOneBy({ id: deliveryId });
}

export async function relayOutboxEvents(): Promise<void> {
  const events = await OutboxEntity.findBy({ status: OutboxStatus.PENDING });
  for (const event of events) {
    await publishOutboxEvent(event);
  }
}

export async function sweepStalledDispatches(): Promise<void> {
  const staleOfferGraceSeconds = await getNumberFlag(
    FlagKeys.STALE_OFFER_GRACE_SECONDS,
    30,
  );
  const staleOffers = await DeliveryOfferEntity.getStalePendingOffers(
    staleOfferGraceSeconds,
  );
  for (const offer of staleOffers) {
    logger.warn("expiring stale offer from sweep", {
      offerId: offer.id,
      deliveryId: offer.deliveryId,
    });
    await expireOffer(offer.id).catch((error) =>
      logger.error("sweep failed to expire offer", {
        offerId: offer.id,
        error: error.message,
      }),
    );
  }

  const dispatchBackoffMs = await getNumberFlag(
    FlagKeys.DISPATCH_BACKOFF_MS,
    60 * 1000,
  );
  const stalled = await DeliveryEntity.getStalledOfferingDeliveries(
    dispatchBackoffMs / 1000 + 30,
  );
  for (const delivery of stalled) {
    logger.warn("re-dispatching stalled delivery from sweep", {
      deliveryId: delivery.id,
      dispatchCycle: delivery.dispatchCycle,
    });
    await dispatchNextOffer(delivery.id, delivery.dispatchCycle).catch(
      (error) =>
        logger.error("sweep failed to re-dispatch delivery", {
          deliveryId: delivery.id,
          error: error.message,
        }),
    );
  }
}

// export async function dispatchAfterDeclinedOffer(
//   offerId: string,
// ): Promise<void> {
//   const offer = await DeliveryOfferEntity.findOneBy({ id: offerId });
//   if (!offer || offer.outcome !== DeliveryOfferOutcome.DECLINED) return;

//   await advanceAfterResolvedOffer(offer);
// }
