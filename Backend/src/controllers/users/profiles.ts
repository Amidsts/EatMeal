import * as geolib from "geolib";
import { In } from "typeorm";
import { RouteError } from "configs/errors";
import { AppDataSource } from "models/datasource";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { RiderProfileEntity } from "models/riderProfile/rider_profile.entity";
import { OrderEntity } from "models/orders/order.entity";
import { OrderStatus } from "models/orders/order.types";
import { DeliveryEntity } from "models/delivery/delivery.entity";
import { DeliveryStatus } from "models/delivery/delivery.types";
import { RiderAvailabilityEntity } from "models/riderAvailability/rider_availability.entity";
import { fromGeoPoint, toGeoPoint, VehicleType } from "models/address/address.types";
import { UserStatus } from "controllers/users/types_users";
import { getUser } from "controllers/auth/util_auth";
import { changeUserStatus } from "controllers/users/changeUserStatus";
import { assertInServiceArea } from "controllers/addresses/util_service_area";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";

const logger = createLogger(ModuleType.Controller, "PROFILES");

export const PICKUP_MOVE_REVERIFY_METERS = 200;

const LIVE_ORDER_STATUSES = [
  OrderStatus.PENDING,
  OrderStatus.PAYING,
  OrderStatus.PAID,
  OrderStatus.PREPARING,
  OrderStatus.AWAITING_PICKUP,
  OrderStatus.COMMUTING,
];
const LIVE_DELIVERY_STATUSES = [
  DeliveryStatus.PENDING_DISPATCH,
  DeliveryStatus.OFFERING,
  DeliveryStatus.ASSIGNED,
  DeliveryStatus.AT_COOK,
  DeliveryStatus.PICKED_UP,
];

export type CookProfileInput = {
  kitchenName?: string | null;
  bio?: string | null;
  cuisineTags?: string[];
  pickupLine1?: string | null;
  pickupArea?: string | null;
  pickupCity?: string | null;
  pickupState?: string | null;
  latitude?: number;
  longitude?: number;
  pickupInstructions?: string | null;
};

export type RiderProfileInput = {
  vehicleType?: VehicleType | null;
  plateNumber?: string | null;
  serviceCity?: string | null;
};

function profileNotFound() {
  return new RouteError({ message: errors.ONBOARDING_PROFILE_NOT_FOUND }, 404);
}

function profileLocked(reason: string) {
  return new RouteError(errors.ONBOARDING_PROFILE_LOCKED(reason), 409);
}

export function isCookProfileComplete(profile: Partial<CookProfileEntity>): boolean {
  return Boolean(
    profile.kitchenName &&
      profile.pickupLine1 &&
      profile.pickupArea &&
      profile.pickupCity &&
      profile.pickupState &&
      profile.pickupLocation,
  );
}

export function isRiderProfileComplete(profile: Partial<RiderProfileEntity>): boolean {
  return Boolean(
    profile.vehicleType &&
      profile.serviceCity &&
      (profile.vehicleType === VehicleType.BICYCLE || profile.plateNumber),
  );
}

async function assertCookIdle(cookId: string) {
  const [liveOrder, liveDelivery] = await Promise.all([
    OrderEntity.exists({ where: { cookId, status: In(LIVE_ORDER_STATUSES) } }),
    DeliveryEntity.exists({ where: { cookId, status: In(LIVE_DELIVERY_STATUSES) } }),
  ]);
  if (liveOrder || liveDelivery) throw profileLocked("orders in progress");
}

async function assertRiderIdle(riderId: string) {
  const [availability, liveDelivery] = await Promise.all([
    RiderAvailabilityEntity.findOneBy({ riderId }),
    DeliveryEntity.exists({
      where: { assignedRiderId: riderId, status: In(LIVE_DELIVERY_STATUSES) },
    }),
  ]);
  if (availability?.online || availability?.activeDeliveryId || liveDelivery) {
    throw profileLocked("an active delivery or are online");
  }
}

function cookNeedsReverification(
  current: CookProfileEntity,
  next: Partial<CookProfileEntity>,
): boolean {
  if (!current.verifiedAt) return false;

  const sameText = (a?: string | null, b?: string | null) =>
    (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
  if (!sameText(current.pickupCity, next.pickupCity)) return true;
  if (!sameText(current.pickupState, next.pickupState)) return true;

  if (current.pickupLocation && next.pickupLocation) {
    const moved = geolib.getDistance(
      fromGeoPoint(current.pickupLocation),
      fromGeoPoint(next.pickupLocation),
    );
    return moved > PICKUP_MOVE_REVERIFY_METERS;
  }
  return current.pickupLocation !== next.pickupLocation;
}

export async function getCookProfile(userId: string) {
  const profile = await CookProfileEntity.findOneBy({ userId });
  if (!profile) throw profileNotFound();
  return profile;
}

export async function getRiderProfile(userId: string) {
  const profile = await RiderProfileEntity.findOneBy({ userId });
  if (!profile) throw profileNotFound();
  return profile;
}

export async function updateCookProfile(userId: string, input: CookProfileInput) {
  logger.info("update cook profile request", { userId, fields: Object.keys(input) });

  const { latitude, longitude, ...fields } = input;
  const next: Partial<CookProfileEntity> = { ...fields };
  if (latitude !== undefined && longitude !== undefined) {
    await assertInServiceArea(latitude, longitude);
    next.pickupLocation = toGeoPoint(latitude, longitude);
  }

  const current = await getCookProfile(userId);
  const merged = { ...current, ...next };
  const reverify = cookNeedsReverification(current, merged);
  if (reverify) await assertCookIdle(userId);

  await saveProfile({
    userId,
    reverify,
    complete: isCookProfileComplete(merged),
    wasCompletedAt: current.profileCompletedAt,
    save: (manager, extra) =>
      manager.getRepository(CookProfileEntity).update({ userId }, { ...next, ...extra }),
  });

  return getCookProfile(userId);
}

export async function updateRiderProfile(userId: string, input: RiderProfileInput) {
  logger.info("update rider profile request", { userId, fields: Object.keys(input) });

  const current = await getRiderProfile(userId);
  const merged = { ...current, ...input };
  const reverify =
    !!current.verifiedAt &&
    input.vehicleType !== undefined &&
    input.vehicleType !== current.vehicleType;
  if (reverify) await assertRiderIdle(userId);

  await saveProfile({
    userId,
    reverify,
    complete: isRiderProfileComplete(merged),
    wasCompletedAt: current.profileCompletedAt,
    save: (manager, extra) =>
      manager.getRepository(RiderProfileEntity).update({ userId }, { ...input, ...extra }),
  });

  return getRiderProfile(userId);
}

async function saveProfile({
  userId,
  reverify,
  complete,
  wasCompletedAt,
  save,
}: {
  userId: string;
  reverify: boolean;
  complete: boolean;
  wasCompletedAt: Date | null;
  save: (
    manager: import("typeorm").EntityManager,
    extra: { profileCompletedAt: Date | null; verifiedAt?: null },
  ) => Promise<unknown>;
}) {
  const user = await getUser(userId);

  await AppDataSource.transaction(async (manager) => {
    await save(manager, {
      profileCompletedAt: complete ? (wasCompletedAt ?? new Date()) : null,
      ...(reverify ? { verifiedAt: null } : {}),
    });

    if (reverify && user.status === UserStatus.ACTIVE) {
      await changeUserStatus(
        {
          userId,
          to: UserStatus.PENDING_VERIFICATION,
          reason: "PROFILE_REVERIFICATION",
          actorId: userId,
        },
        manager,
      );
    }
  });

  if (reverify) {
    logger.info("profile change requires re-verification", { userId });
  }
}
