import { In, IsNull } from "typeorm";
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
import { OutboxEventType } from "models/outbox/outbox.types";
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
import { addMoney, compareMoney, negateMoney } from "utils/money";
import { assertEarningWalletExists, publishOutboxEvent } from "./util_delivery";
import {
  FailDeliveryPayload,
  RiderDeliveryActionPayload,
  UpdateRiderAvailabilityPayload,
} from "./types_delivery";
import { getNumberFlag } from "controllers/featureFlag";
import { FlagKeys } from "controllers/featureFlag/flagKeys";
import { dispatchNextCandidate } from "./dispatchCandidate";

const logger = createLogger(ModuleType.Controller, "DELIVERY");

const DISBURSEMENT_LEDGER_REASON = "delivery_disbursement";

export async function markOrderReady(cookId: string, orderId: string) {
  logger.info("marking order ready for delivery", { cookId, orderId });

  const order = await OrderEntity.getOrder({ id: orderId, cookId });
  if (!order) throw new RouteError(errors.ORDER_NOT_FOUND, 404);

  if (order.status === OrderStatus.AWAITING_PICKUP) return order;
  if (![OrderStatus.PAID, OrderStatus.PREPARING].includes(order.status)) {
    throw new RouteError(errors.ORDER_STATUS_NOT_ALLOWED, 400);
  }
  if (order.cookId !== cookId) {
    throw new RouteError(errors.ORDER_NOT_OWNED_BY_COOK);
  }

  await assertEarningWalletExists(cookId, WalletType.COOK, order.currency);
  const delivery = await DeliveryEntity.findOneByParams({ orderId });
  if (!delivery) throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);

  const outboxEvent = await AppDataSource.transaction(async (manager) => {
    const deliveryUpdated = await DeliveryEntity.updateByParams(
      { id: delivery.id },
      { status: DeliveryStatus.OFFERING },
      manager,
    );
    if (!deliveryUpdated.affected) {
      throw new InternalError("unable to update delivery status");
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

    return OutboxEntity.createEvent(manager, {
      eventType: OutboxEventType.DELIVERY_READY_FOR_DISPATCH,
      payload: { deliveryId: delivery.id, orderId },
    });
  });

  await publishOutboxEvent(outboxEvent);

  logger.info("order ready, dispatch started", {
    orderId,
    deliveryId: delivery.id,
  });
}

export async function updateRiderAvailability({
  riderId,
  online,
  latitude,
  longitude,
}: UpdateRiderAvailabilityPayload): Promise<RiderAvailabilityEntity> {
  if (online) await assertEarningWalletExists(riderId, WalletType.RIDER);

  await AppDataSource.manager
    .createQueryBuilder()
    .insert()
    .into(RiderAvailabilityEntity)
    .values({
      riderId,
      online,
      latitude: latitude.toFixed(6),
      longitude: longitude.toFixed(6),
      lastPingAt: () => "now()",
      updatedAt: () => "now()",
    })
    .orUpdate(
      ["online", "latitude", "longitude", "last_ping_at", "updated_at"],
      ["rider_id"],
    )
    .execute();

  const availability = await RiderAvailabilityEntity.findOneByParams({
    riderId,
  });
  if (!availability) {
    throw new InternalError("unable to update rider availability");
  }
  return availability;
}

export async function expireOffer(offerId: string): Promise<void> {
  const offerRepository = AppDataSource.manager.getRepository(
    DeliveryOfferEntity,
  );
  const offer = await DeliveryOfferEntity.findOneBy({ id: offerId });
  if (!offer) return;

  await AppDataSource.manager
    .createQueryBuilder()
    .update(DeliveryOfferEntity)
    .set({ outcome: DeliveryOfferOutcome.EXPIRED })
    .where("id = :offerId", { offerId })
    .andWhere("outcome = :pending", {
      pending: DeliveryOfferOutcome.PENDING,
    })
    .execute();

  const current = await offerRepository.findOneBy({ id: offerId });
  if (!current) return;
  if (
    current.outcome === DeliveryOfferOutcome.EXPIRED ||
    current.outcome === DeliveryOfferOutcome.DECLINED
  ) {
    await advanceAfterResolvedOffer(current);
  }
}

export async function advanceAfterResolvedOffer(
  offer: DeliveryOfferEntity,
): Promise<void> {
  const [delivery, latestOffer] = await Promise.all([
    DeliveryEntity.findOneByParams({ id: offer.deliveryId }),
    AppDataSource.manager.getRepository(DeliveryOfferEntity).findOne({
      where: { deliveryId: offer.deliveryId },
      order: { offeredAt: "DESC", createdAt: "DESC" },
      select: { id: true },
    }),
  ]);
  if (
    !delivery ||
    delivery.status !== DeliveryStatus.OFFERING ||
    delivery.dispatchCycle !== offer.cycle ||
    latestOffer?.id !== offer.id
  ) {
    return;
  }

  await dispatchNextCandidate(offer.deliveryId, offer.cycle);
}

export async function getCurrentOffer(riderId: string): Promise<{
  offer: DeliveryOfferEntity;
  delivery: Pick<
    DeliveryEntity,
    "id" | "status" | "pickupLat" | "pickupLng" | "deliveryFee"
  >;
} | null> {
  const offer = await DeliveryOfferEntity.getCurrentOfferForRider(riderId);
  if (!offer) return null;

  const delivery = await DeliveryEntity.findOneByParams({
    id: offer.deliveryId,
  });
  if (!delivery) return null;
  const { id, status, pickupLat, pickupLng, deliveryFee } = delivery;
  return { offer, delivery: { id, status, pickupLat, pickupLng, deliveryFee } };
}

export async function acceptOffer(
  riderId: string,
  offerId: string,
): Promise<DeliveryEntity> {
  logger.info("accepting offer", { riderId, offerId });

  const offer = await DeliveryOfferEntity.getOffer(offerId);
  if (!offer || offer.riderId !== riderId) {
    throw new RouteError(errors.OFFER_NOT_FOUND, 404);
  }
  if (offer.outcome === DeliveryOfferOutcome.ACCEPTED) {
    const delivery = await DeliveryEntity.findOneByParams({
      id: offer.deliveryId,
    });
    if (!delivery) throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);
    return delivery;
  }

  await AppDataSource.transaction(async (manager) => {
    const delivery = await manager.getRepository(DeliveryEntity).findOne({
      where: { id: offer.deliveryId },
      lock: { mode: "pessimistic_write" },
    });
    if (!delivery) throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);

    const accepted = await DeliveryOfferEntity.resolveIfPending(manager, {
      id: offerId,
      riderId,
      outcome: DeliveryOfferOutcome.ACCEPTED,
      requireUnexpired: true,
    });
    if (!accepted) {
      throw new RouteError(
        offer.outcome === DeliveryOfferOutcome.PENDING
          ? errors.OFFER_EXPIRED
          : errors.OFFER_ALREADY_RESOLVED,
        400,
      );
    }

    const claimed = await RiderAvailabilityEntity.updateByParams(
      { riderId, activeDeliveryId: IsNull() },
      { activeDeliveryId: offer.deliveryId },
      manager,
    );
    if (claimed.affected !== 1) throw new RouteError(errors.RIDER_BUSY, 400);

    const assigned = await DeliveryEntity.updateByParams(
      { id: offer.deliveryId, status: DeliveryStatus.OFFERING },
      { status: DeliveryStatus.ASSIGNED, assignedRiderId: riderId },
      manager,
    );
    if (assigned.affected !== 1)
      throw new RouteError(errors.OFFER_ALREADY_TAKEN, 400);

    await manager
      .getRepository(OrderEntity)
      .update({ id: delivery.orderId }, { dispatcherId: riderId });
  });

  logger.info("offer accepted", {
    riderId,
    offerId,
    deliveryId: offer.deliveryId,
  });
  const delivery = await DeliveryEntity.findOneByParams({
    id: offer.deliveryId,
  });
  if (!delivery) throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);
  return delivery;
}

export async function declineOffer(
  riderId: string,
  offerId: string,
): Promise<void> {
  logger.info("declining offer", { riderId, offerId });

  const offer = await DeliveryOfferEntity.getOffer(offerId);
  if (!offer || offer.riderId !== riderId) {
    throw new RouteError(errors.OFFER_NOT_FOUND, 404);
  }
  if (offer.outcome === DeliveryOfferOutcome.DECLINED) return;

  const declined = await DeliveryOfferEntity.resolveIfPending(
    AppDataSource.manager,
    {
      id: offerId,
      riderId,
      outcome: DeliveryOfferOutcome.DECLINED,
      requireUnexpired: true,
    },
  );
  if (!declined) {
    throw new RouteError(
      offer.outcome === DeliveryOfferOutcome.PENDING
        ? errors.OFFER_EXPIRED
        : errors.OFFER_ALREADY_RESOLVED,
      400,
    );
  }

  try {
    await enqueueDispatchOffer({
      deliveryId: offer.deliveryId,
      jobId: `declined-${offerId}`,
      afterOfferId: offerId,
    });
  } catch (error) {
    logger.error("failed to enqueue dispatch after decline", {
      offerId,
      deliveryId: offer.deliveryId,
      error: error.message,
    });
  }
}

async function transitionAssignedDelivery({
  riderId,
  deliveryId,
  from,
  to,
  apply,
}: {
  riderId: string;
  deliveryId: string;
  from: DeliveryStatus;
  to: DeliveryStatus;
  apply: (
    manager: typeof AppDataSource.manager,
    delivery: DeliveryEntity,
  ) => Promise<boolean>;
}): Promise<DeliveryEntity> {
  const delivery = await DeliveryEntity.findOneByParams({
    id: deliveryId,
    assignedRiderId: riderId,
  });
  if (!delivery) throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);
  if (delivery.status === to) return delivery;
  if (delivery.status !== from) {
    throw new RouteError(
      errors.DELIVERY_ILLEGAL_TRANSITION(delivery.status),
      400,
    );
  }

  const applied = await AppDataSource.transaction((manager) =>
    apply(manager, delivery),
  );
  const current = await DeliveryEntity.findOneByParams({ id: deliveryId });
  if (!current) throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);
  if (!applied && current.status !== to) {
    throw new RouteError(
      errors.DELIVERY_ILLEGAL_TRANSITION(current.status),
      400,
    );
  }

  logger.info("delivery transitioned", { deliveryId, riderId, from, to });
  return current;
}

export async function markAtCook({
  riderId,
  deliveryId,
}: RiderDeliveryActionPayload): Promise<DeliveryEntity> {
  return transitionAssignedDelivery({
    riderId,
    deliveryId,
    from: DeliveryStatus.ASSIGNED,
    to: DeliveryStatus.AT_COOK,
    apply: async (manager) => {
      const result = await DeliveryEntity.updateByParams(
        {
          id: deliveryId,
          assignedRiderId: riderId,
          status: DeliveryStatus.ASSIGNED,
        },
        { status: DeliveryStatus.AT_COOK },
        manager,
      );
      return result.affected === 1;
    },
  });
}

export async function markPickedUp({
  riderId,
  deliveryId,
}: RiderDeliveryActionPayload): Promise<DeliveryEntity> {
  return transitionAssignedDelivery({
    riderId,
    deliveryId,
    from: DeliveryStatus.AT_COOK,
    to: DeliveryStatus.PICKED_UP,
    apply: async (manager, delivery) => {
      const pickedUp = await DeliveryEntity.updateByParams(
        {
          id: deliveryId,
          assignedRiderId: riderId,
          status: DeliveryStatus.AT_COOK,
        },
        { status: DeliveryStatus.PICKED_UP },
        manager,
      );
      if (pickedUp.affected !== 1) return false;

      const orderUpdated = await manager
        .getRepository(OrderEntity)
        .update(
          { id: delivery.orderId, status: OrderStatus.AWAITING_PICKUP },
          { status: OrderStatus.COMMUTING },
        );
      if (orderUpdated.affected !== 1) {
        logger.error("order not awaiting pickup at pickup time", {
          deliveryId,
          orderId: delivery.orderId,
        });
        throw new RouteError(
          errors.DELIVERY_ILLEGAL_TRANSITION(delivery.status),
          400,
        );
      }
      return true;
    },
  });
}

export async function failDelivery({
  riderId,
  deliveryId,
  note,
}: FailDeliveryPayload): Promise<DeliveryEntity> {
  const delivery = await transitionAssignedDelivery({
    riderId,
    deliveryId,
    from: DeliveryStatus.PICKED_UP,
    to: DeliveryStatus.FAILED,
    apply: async (manager) => {
      const failed = await DeliveryEntity.updateByParams(
        {
          id: deliveryId,
          assignedRiderId: riderId,
          status: DeliveryStatus.PICKED_UP,
        },
        { status: DeliveryStatus.FAILED, note, failedAt: new Date() },
        manager,
      );
      if (failed.affected !== 1) return false;

      await RiderAvailabilityEntity.releaseFromDelivery(
        manager,
        riderId,
        deliveryId,
      );
      return true;
    },
  });

  logger.error("critical: delivery failed, escrow still held, needs ops", {
    deliveryId,
    orderId: delivery.orderId,
    riderId,
  });
  return delivery;
}

export async function completeDelivery({
  riderId,
  deliveryId,
}: RiderDeliveryActionPayload): Promise<DeliveryEntity> {
  logger.info("completing delivery", { riderId, deliveryId });

  const existing = await DeliveryEntity.findOneByParams({
    id: deliveryId,
    assignedRiderId: riderId,
  });
  if (!existing) throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);
  if (existing.status === DeliveryStatus.COMPLETED) return existing;

  const { currency } = await OrderEntity.findOne({
    where: { id: existing.orderId },
  });
  const [escrowWallet, revenueWallet, cookWallet, riderWallet] =
    await Promise.all([
      WalletEntity.getSystemWallet(WalletType.ESCROW, currency),
      WalletEntity.getSystemWallet(WalletType.REVENUE, currency),
      WalletEntity.getWallet({
        userId: existing.cookId,
        type: WalletType.COOK,
        currency,
      }),
      WalletEntity.getWallet({
        userId: riderId,
        type: WalletType.RIDER,
        currency,
      }),
    ]);
  if (!escrowWallet || !revenueWallet || !cookWallet || !riderWallet) {
    logger.error("critical: wallet missing at delivery completion", {
      deliveryId,
      escrow: !!escrowWallet,
      revenue: !!revenueWallet,
      cook: !!cookWallet,
      rider: !!riderWallet,
    });
    throw new RouteError(errors.EARNING_WALLET_MISSING, 400);
  }

  const outboxEvent = await AppDataSource.transaction(async (manager) => {
    const delivery = await manager.getRepository(DeliveryEntity).findOne({
      where: { id: deliveryId },
      lock: { mode: "pessimistic_write" },
    });
    if (!delivery || delivery.assignedRiderId !== riderId) {
      throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);
    }
    if (delivery.status === DeliveryStatus.COMPLETED) return null;
    if (delivery.status !== DeliveryStatus.PICKED_UP) {
      throw new RouteError(
        errors.DELIVERY_ILLEGAL_TRANSITION(delivery.status),
        400,
      );
    }

    const order = await manager
      .getRepository(OrderEntity)
      .findOne({ where: { id: delivery.orderId } });

    const escrowHold = await PendingBalanceEntity.getPendingBalance(manager, {
      walletId: escrowWallet.id,
      referenceId: order.id,
      reason: PendingBalanceReason.ESCROW_HOLD,
    });
    if (
      !escrowHold ||
      escrowHold.status !== PendingBalanceStatus.HELD ||
      compareMoney(escrowHold.amount, order.total) !== 0 ||
      compareMoney(
        addMoney(order.subTotal, order.deliveryFee, order.serviceFee),
        order.total,
      ) !== 0
    ) {
      logger.error("critical: escrow mismatch at delivery completion", {
        deliveryId,
        orderId: order.id,
        escrowHoldStatus: escrowHold?.status,
      });
      throw new RouteError(errors.DELIVERY_ESCROW_MISMATCH, 400);
    }

    const journal = await JournalEntity.createJournal(manager, {
      eventType: EventType.DISBURSEMENT,
    });

    const escrowDebited = await WalletEntity.debitBalanceIfSufficient(
      manager,
      escrowWallet.id,
      order.total,
    );
    if (!escrowDebited) {
      throw new Error(`escrow debit failed for delivery ${deliveryId}`);
    }

    const legs = [
      { walletId: escrowWallet.id, amount: negateMoney(order.total) },
      { walletId: cookWallet.id, amount: order.subTotal },
      { walletId: riderWallet.id, amount: order.deliveryFee },
      { walletId: revenueWallet.id, amount: order.serviceFee },
    ];
    await LedgerEntity.createLedgerEntries(
      manager,
      legs.map((leg) => ({
        ...leg,
        journalId: journal.id,
        referenceId: delivery.id,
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

    await PendingBalanceEntity.insertIfNotExists(manager, {
      walletId: cookWallet.id,
      referenceId: delivery.id,
      reason: PendingBalanceReason.COOK_EARNING_PENDING,
      amount: order.subTotal,
      status: PendingBalanceStatus.HELD,
    });

    const escrowReleased = await PendingBalanceEntity.releaseIfHeld(manager, {
      walletId: escrowWallet.id,
      referenceId: order.id,
      reason: PendingBalanceReason.ESCROW_HOLD,
    });
    if (!escrowReleased) {
      throw new Error(`escrow hold release failed for order ${order.id}`);
    }

    const completed = await DeliveryEntity.updateByParams(
      { id: deliveryId, status: DeliveryStatus.PICKED_UP },
      { status: DeliveryStatus.COMPLETED, completedAt: new Date() },
      manager,
    );
    if (completed.affected !== 1) {
      throw new Error(`delivery ${deliveryId} changed under row lock`);
    }

    const orderDelivered = await manager
      .getRepository(OrderEntity)
      .update(
        { id: order.id, status: OrderStatus.COMMUTING },
        { status: OrderStatus.DELIVERED, deliveredAt: new Date() },
      );
    if (orderDelivered.affected !== 1) {
      throw new Error(`order ${order.id} not COMMUTING at delivery completion`);
    }

    await RiderAvailabilityEntity.releaseFromDelivery(
      manager,
      riderId,
      deliveryId,
    );

    return OutboxEntity.createEvent(manager, {
      eventType: OutboxEventType.DELIVERY_COMPLETED,
      payload: { deliveryId, orderId: order.id },
    });
  });

  if (outboxEvent) {
    await publishOutboxEvent(outboxEvent);
    logger.info("delivery completed", { deliveryId, riderId });
  }

  const delivery = await DeliveryEntity.findOneByParams({ id: deliveryId });
  if (!delivery) throw new RouteError(errors.DELIVERY_NOT_FOUND, 404);
  return delivery;
}

export async function relayOutboxEvents(): Promise<void> {
  const events = await OutboxEntity.getPendingEvents();
  for (const event of events) {
    await publishOutboxEvent(event);
  }
}

export async function handleDeliveryCompleted(
  deliveryId: string,
): Promise<void> {
  logger.info("delivery completed event received", { deliveryId });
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
  const staleSeconds = dispatchBackoffMs / 1000 + 30;
  const stalled = await DeliveryEntity.getStalledOfferingDeliveries(
    staleSeconds,
  );
  for (const delivery of stalled) {
    logger.warn("re-dispatching stalled delivery from sweep", {
      deliveryId: delivery.id,
      dispatchCycle: delivery.dispatchCycle,
    });
    await dispatchNextCandidate(delivery.id, delivery.dispatchCycle).catch(
      (error) =>
        logger.error("sweep failed to re-dispatch delivery", {
          deliveryId: delivery.id,
          error: error.message,
        }),
    );
  }
}

export async function dispatchAfterDeclinedOffer(
  offerId: string,
): Promise<void> {
  const offer = await DeliveryOfferEntity.getOffer(offerId);
  if (!offer || offer.outcome !== DeliveryOfferOutcome.DECLINED) return;

  await advanceAfterResolvedOffer(offer);
}
