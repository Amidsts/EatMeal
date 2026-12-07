import { UserEntity } from "models/users/users.entity";
import { UserStatus } from "controllers/users/types_users";
import * as geolib from "geolib";
import { AppDataSource } from "models/datasource";
import { DeliveryEntity } from "models/delivery/delivery.entity";
import { DeliveryStatus } from "models/delivery/delivery.types";
import { DeliveryOfferEntity } from "models/deliveryOffer/delivery_offer.entity";
import { enqueueDispatchOffer, enqueueOfferExpiry } from "workers/queues";
import createLogger, { ModuleType } from "utils/logger";
import { DispatchRider, MatchQuery } from "./types_delivery";
import { getArrayConfig, getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { DeliveryOfferOutcome } from "models/deliveryOffer/delivery_offer.types";
import { RiderAvailabilityEntity } from "models/riderAvailability/rider_availability.entity";

const logger = createLogger(ModuleType.Controller, "DELIVERY");

export async function dispatchNextOffer(
  deliveryId: string,
  expectedCycle?: number,
): Promise<void> {
  const delivery = await DeliveryEntity.findOneBy({ id: deliveryId });
  if (
    !delivery ||
    delivery.status !== DeliveryStatus.OFFERING ||
    (expectedCycle !== undefined && delivery.dispatchCycle !== expectedCycle)
  ) {
    return;
  }

  let deliveryOffer = await DeliveryOfferEntity.findOne({
    where: { deliveryId },
    order: { createdAt: "DESC" },
  });
  if (deliveryOffer && deliveryOffer.outcome === DeliveryOfferOutcome.PENDING)
    return;

  const rider = await findNearestRider(delivery);
  if (!rider) {
    await backOffDispatchOffer(delivery);
    return;
  }

  const offerTtlSeconds = await getNumberConfig(ConfigKeys.OFFER_TTL_SECONDS, 25);
  const insertedOffer = await DeliveryOfferEntity.insert({
    deliveryId,
    riderId: rider.riderId,
    cycle: delivery.dispatchCycle,
    outcome: DeliveryOfferOutcome.PENDING,
    offeredAt: () => "now()",
    expiresAt: () => `now() + make_interval(secs => ${offerTtlSeconds})`,
  });

  if (!insertedOffer.identifiers.length) return;

  const deliveryOfferId = insertedOffer.identifiers[0]?.id;
  await enqueueOfferExpiry(deliveryOfferId, (offerTtlSeconds + 1) * 1000);

  logger.info("delivery offered", {
    deliveryId,
    deliveryOfferId,
    distanceMeters: rider.distanceMeters,
  });
}

async function findNearestRider(
  delivery: DeliveryEntity,
): Promise<DispatchRider | undefined> {
  if (delivery.pickupLat === null || delivery.pickupLng === null) {
    logger.error("critical: delivery has no pickup location", {
      deliveryId: delivery.id,
      cookId: delivery.cookId,
    });
    return;
  }

  const deliveryOffers = await DeliveryOfferEntity.find({
    where: { deliveryId: delivery.id, cycle: delivery.dispatchCycle },
    select: { riderId: true },
  });

  const riderIds = deliveryOffers.map((offer) => offer.riderId);
  const excludeRiderIds = [...riderIds, delivery.cookId, delivery.customerId];

  const dispatchRadiiMeters = await getArrayConfig<number>(
    ConfigKeys.DISPATCH_RADII_METERS,
    [3000, 6000, 10000],
  );
  for (const radiusMeters of dispatchRadiiMeters) {
    const riders = await findDispatchRiders({
      pickupLat: Number(delivery.pickupLat),
      pickupLng: Number(delivery.pickupLng),
      radiusMeters,
      excludeRiderIds,
    });
    if (riders.length) return riders[0];
  }

  return;
}

async function backOffDispatchOffer(delivery: DeliveryEntity): Promise<void> {
  const maxDispatchCycles = await getNumberConfig(
    ConfigKeys.MAX_DISPATCH_CYCLES,
    5,
  );
  const nextCycle = delivery.dispatchCycle + 1;
  const givingUp = nextCycle >= maxDispatchCycles;

  logger.info("attempting to back off dispatch offer", {
    deliveryId: delivery.id,
    cycles: nextCycle,
    givingUp,
  });

  const deliveryUpdate = await AppDataSource.manager
    .createQueryBuilder()
    .update(DeliveryEntity)
    .set(
      givingUp
        ? { status: DeliveryStatus.PENDING_DISPATCH, dispatchCycle: nextCycle }
        : { dispatchCycle: nextCycle },
    )
    .where("id = :deliveryId", { deliveryId: delivery.id })
    .andWhere("status = :status", { status: DeliveryStatus.OFFERING })
    .andWhere(
      `NOT EXISTS (
        SELECT 1
        FROM delivery_offers offer
        WHERE offer.delivery_id = :deliverieId
          AND offer.outcome = :pendingOutcome
      )`,
      { pendingOutcome: "PENDING", deliveryId: delivery.id },
    )
    .execute();

  if (deliveryUpdate.affected !== 1) return;

  if (givingUp) return;

  try {
    const dispatchBackoffMs = await getNumberConfig(
      ConfigKeys.DISPATCH_BACKOFF_MS,
      60 * 1000,
    );
    await enqueueDispatchOffer({
      deliveryId: delivery.id,
      jobId: `${delivery.id}-cycle-${nextCycle}`,
      delayMs: dispatchBackoffMs,
      expectedCycle: nextCycle,
    });

    logger.info("requeue dispatch offer for delivery", {
      deliveryId: delivery.id,
    });
  } catch (error: any) {
    logger.error("failed to re dispatch offer, sweep will recover", {
      deliveryId: delivery.id,
      nextCycle,
      error: error.message,
    });
  }
}

export async function findDispatchRiders(
  q: MatchQuery,
): Promise<DispatchRider[]> {
  const metersPerDegree = await getNumberConfig(
    ConfigKeys.METERS_PER_DEGREE_LAT,
    111_320,
  );
  const latDelta = q.radiusMeters / metersPerDegree;
  const lngDelta =
    q.radiusMeters /
    (metersPerDegree * Math.max(Math.cos((q.pickupLat * Math.PI) / 180), 0.01));

  const ridersQuery = AppDataSource.manager
    .getRepository(RiderAvailabilityEntity)
    .createQueryBuilder("rider")
    .innerJoin(UserEntity, "user", "user.id = rider.rider_id")
    .where("user.status = :activeStatus", { activeStatus: UserStatus.ACTIVE })
    .andWhere("rider.online = true")
    .andWhere("rider.active_delivery_id IS NULL")
    .andWhere("rider.latitude BETWEEN :minLat AND :maxLat", {
      minLat: q.pickupLat - latDelta,
      maxLat: q.pickupLat + latDelta,
    })
    .andWhere("rider.longitude BETWEEN :minLng AND :maxLng", {
      minLng: q.pickupLng - lngDelta,
      maxLng: q.pickupLng + lngDelta,
    });
  if (q.excludeRiderIds.length) {
    ridersQuery.andWhere("rider.rider_id NOT IN (:...excludeRiderIds)", {
      excludeRiderIds: q.excludeRiderIds,
    });
  }
  const riders = await ridersQuery.getMany();

  return riders
    .map((rider) => ({
      riderId: rider.riderId,
      distanceMeters: geolib.getDistance(
        { latitude: q.pickupLat, longitude: q.pickupLng },
        {
          latitude: Number(rider.latitude),
          longitude: Number(rider.longitude),
        },
      ),
    }))
    .filter((candidate) => candidate.distanceMeters <= q.radiusMeters)
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}
