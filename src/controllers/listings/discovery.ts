import moment from "moment-timezone";
import { RouteError } from "configs/errors";
import { redisClient } from "configs/redis";
import { redisKeys } from "configs/redis/keys";
import { getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { UserStatus } from "controllers/users/types_users";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { AppDataSource } from "models/datasource";
import { ListingStatus } from "models/listings/listings.types";
import { countryTimezone, DATE_FORMAT, startOfDate } from "utils/dateTime";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { UUID_PATTERN } from "utils/helpers";
import { toMoney } from "utils/money";
import { DiscoverListingsInput, PublicListing } from "./types_discovery";

const logger = createLogger(ModuleType.Controller, "DISCOVERY");

const LISTING_CACHE_TTL_SECONDS = 60;

const PUBLIC_COLUMNS = `
  listing.id, listing.dish_id, listing.cook_id, listing.delivery_date, listing.order_deadline,
  listing.pickup_window_start, listing.pickup_window_end, listing.price, listing.currency,
  listing.max_portion, listing.reserved_portions, listing.max_portions_per_order, listing.status,
  dish.name AS dish_name, dish.description AS dish_description,
  dish.portion_description AS dish_portion_description,
  dish.dietary_tags AS dish_dietary_tags, dish.allergens AS dish_allergens,
  kitchenAddress.city AS pickup_city, kitchenAddress.state AS pickup_state,
  kitchenAddress.country AS pickup_country,
  cp.kitchen_name, cp.kitchen_photo_urls`;

const PUBLIC_JOINS = `
  FROM listings listing
  JOIN dishes dish ON dish.id = listing.dish_id
  JOIN users cook ON cook.id = listing.cook_id
  JOIN addresses kitchenAddress ON kitchenAddress.user_id = listing.cook_id AND kitchenAddress.type = 'KITCHEN_ADDRESS'
  LEFT JOIN cook_profiles cp ON cp.user_id = listing.cook_id`;

const secondsUntil = (instant: Date, now: Date) =>
  Math.max(0, Math.floor((new Date(instant).getTime() - now.getTime()) / 1000));

type DiscoveryCursor = {
  date: string;
  distanceMeters: number;
  deadline: string;
  id: string;
};

export async function discoverListings({
  customerId,
  date,
  cursor,
  limit,
}: DiscoverListingsInput) {
  const cursorPayload = cursor ? decodeCursor(cursor) : null;
  if (cursorPayload && date && cursorPayload.date !== date) {
    throw new RouteError(errors.COMMON_INVALID_CURSOR, 400);
  }

  const customerAddress = await AddressEntity.findOne({
    where: { userId: customerId, type: AddressType.DELIVERY_ADDRESS },
    order: { createdAt: "DESC", id: "DESC" },
  });
  if (!customerAddress) throw new RouteError(errors.ADDRESS_NOT_FOUND, 404);

  let timezone: string;
  try {
    timezone = countryTimezone(customerAddress.country);
  } catch {
    logger.info("discovery address outside any market", {
      customerId,
      addressId: customerAddress.id,
    });
    throw new RouteError(errors.ADDRESS_NOT_SUPPORTED, 422);
  }

  const [daysWindow, discoveryRadius, maxRoadDistance, roadFactorBps] =
    await Promise.all([
      getNumberConfig(ConfigKeys.DELIVERY_DAYS_WINDOW, 14),
      getNumberConfig(ConfigKeys.MAX_DISCOVERY_RADIUS_M, 25_000),
      getNumberConfig(ConfigKeys.MAX_DELIVERY_DISTANCE_M, 20_000),
      getNumberConfig(ConfigKeys.ROAD_FACTOR_BPS, 13_000),
    ]);

  const now = new Date();
  const today = moment.tz(now, timezone).startOf("day");
  const deliveryDate = cursorPayload?.date ?? date ?? today.format(DATE_FORMAT);
  const deliveryMoment = moment.tz(deliveryDate, DATE_FORMAT, timezone);
  if (
    deliveryMoment.isBefore(today) ||
    deliveryMoment.isAfter(today.clone().add(daysWindow, "days"))
  ) {
    return { date: deliveryDate, count: 0, items: [], nextCursor: null };
  }

  // PostGIS measures straight-line distance; couriers drive roads, which are longer.
  //   road = straight x roadFactorBps / 10_000   (13_000 bps = 1.3x)
  // The delivery limit is on road distance, so solve for the straight-line search radius:
  //   straight <= road x 10_000 / roadFactorBps
  // e.g. 10 km limit at 1.3x -> 7,692 m radius. Capped by the general discovery radius.

  const straightLineDistance = (maxRoadDistance * 10_000) / roadFactorBps;
  const newDiscoveryRadius = Math.min(discoveryRadius, straightLineDistance);
  const params: unknown[] = [];
  const p = (value: unknown) => `$${params.push(value)}`;

  const customerPoint = `ST_SetSRID(ST_MakePoint(${p(customerAddress.longitude)}, ${p(customerAddress.latitude)}), 4326)::geography`;
  const kitchenPoint = `ST_SetSRID(ST_MakePoint(kitchenAddress.longitude, kitchenAddress.latitude), 4326)::geography`;
  const criteria = `${PUBLIC_JOINS}
     WHERE kitchenAddress.country = ${p(customerAddress.country)}
       AND kitchenAddress.state = ${p(customerAddress.state)}
       AND ST_DWithin(${kitchenPoint}, ${customerPoint}, ${p(newDiscoveryRadius)})
       AND cook.status = '${UserStatus.ACTIVE}'
       AND listing.delivery_date = ${p(startOfDate(deliveryDate, timezone))}
       -- orderable now, or sold out (still shown, not orderable)
       AND ((listing.status = '${ListingStatus.OPEN}' AND listing.order_deadline > ${p(now)}) OR listing.status = '${ListingStatus.SOLD_OUT}')`;

  const pageParams = [...params];
  const q = (value: unknown) => `$${pageParams.push(value)}`;

  const nextPageFilter = cursorPayload
    ? `WHERE (distance_m, deadline_ms, id) > (${q(cursorPayload.distanceMeters)}, ${q(new Date(cursorPayload.deadline))}, ${q(cursorPayload.id)}::uuid)`
    : "";

  const [[{ count }], rows] = await Promise.all([
    AppDataSource.query(`SELECT COUNT(*)::int AS count ${criteria}`, params),
    AppDataSource.query(
      `SELECT * FROM (
         SELECT ${PUBLIC_COLUMNS}, ROUND(ST_Distance(${kitchenPoint}, ${customerPoint}))::int AS distance_m,
                -- trimmed to ms so it round-trips exactly through the JS Date in the cursor
                date_trunc('milliseconds', listing.order_deadline) AS deadline_ms
         ${criteria}
       ) page
       ${nextPageFilter}
       ORDER BY distance_m, deadline_ms, id
       -- one extra row tells us whether another page exists
       LIMIT ${q(limit + 1)}`,
      pageParams,
    ),
  ]);

  const items = rows.slice(0, limit).map((row: any) => ({
    ...toPublicListing(row),
    distanceMeters: row.distance_m,
    secondsToDeadline: secondsUntil(row.order_deadline, now),
  }));
  const last = rows[limit - 1];
  const nextCursor =
    rows.length > limit
      ? Buffer.from(
          JSON.stringify({
            date: deliveryDate,
            distanceMeters: last.distance_m,
            deadline: new Date(last.deadline_ms).toISOString(),
            id: last.id,
          } satisfies DiscoveryCursor),
        ).toString("base64url")
      : null;
  return { date: deliveryDate, count, items, nextCursor };
}

export async function getPublicListing(listingId: string) {
  const now = new Date();
  const cacheKey = redisKeys.listingKey(listingId);
  let listing: PublicListing | null = null;
  try {
    const cached = await redisClient.get(cacheKey);
    if (cached !== null) listing = JSON.parse(cached);
  } catch (error) {
    logger.error("listing cache read failed", {
      listingId,
      error: (error as Error).message,
    });
  }

  if (!listing) {
    const [row] = await AppDataSource.query(
      `SELECT ${PUBLIC_COLUMNS} ${PUBLIC_JOINS} WHERE listing.id = $1 AND listing.status <> $2`,
      [listingId, ListingStatus.DRAFT],
    );
    if (!row) throw new RouteError(errors.LISTING_NOT_FOUND, 404);
    listing = toPublicListing(row);
    try {
      await redisClient.set(
        cacheKey,
        JSON.stringify(listing),
        "EX",
        LISTING_CACHE_TTL_SECONDS,
      );
    } catch (error) {
      logger.error("listing cache write failed", {
        listingId,
        error: (error as Error).message,
      });
    }
  }

  return {
    ...listing,
    secondsToDeadline: secondsUntil(listing.orderDeadline, now),
  };
}

function toPublicListing(row: any): PublicListing {
  return {
    id: row.id,
    dishId: row.dish_id,
    deliveryDate: row.delivery_date,
    orderDeadline: row.order_deadline,
    pickupWindowStart: row.pickup_window_start,
    pickupWindowEnd: row.pickup_window_end,
    price: toMoney(row.price),
    currency: row.currency,
    maxPortionsPerOrder: row.max_portions_per_order,
    remainingPortions: row.max_portion - row.reserved_portions,
    status: row.status,
    timezone: countryTimezone(row.pickup_country),
    dish: {
      name: row.dish_name,
      description: row.dish_description,
      portionDescription: row.dish_portion_description,
      dietaryTags: row.dish_dietary_tags,
      allergens: row.dish_allergens,
    },
    pickup: { city: row.pickup_city, state: row.pickup_state },
    cook: {
      id: row.cook_id,
      kitchenName: row.kitchen_name ?? null,
      photo: row.kitchen_photo_urls?.[0] ?? null,
    },
  };
}

function decodeCursor(cursor: string): DiscoveryCursor {
  let payload: Partial<DiscoveryCursor> | null;
  try {
    payload = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new RouteError(errors.COMMON_INVALID_CURSOR, 400);
  }
  if (
    !payload ||
    typeof payload.date !== "string" ||
    !moment(payload.date, DATE_FORMAT, true).isValid() ||
    !Number.isInteger(payload.distanceMeters) ||
    typeof payload.deadline !== "string" ||
    Number.isNaN(Date.parse(payload.deadline)) ||
    typeof payload.id !== "string" ||
    !UUID_PATTERN.test(payload.id)
  ) {
    throw new RouteError(errors.COMMON_INVALID_CURSOR, 400);
  }
  return payload as DiscoveryCursor;
}
