import moment from "moment-timezone";
import { Not } from "typeorm";
import { RouteError } from "configs/errors";
import { getCookTimezone } from "controllers/cook/util_cook";
import { getCookDish } from "controllers/dishes";
import { DishStatus } from "models/dishes/dishes.types";
import { ListingEntity } from "models/listings/listings.entity";
import { ListingStatus } from "models/listings/listings.types";
import { localDateTime, startOfDate } from "utils/dateTime";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { toMoney } from "utils/money";
import { CreateListingInput, ListingPatch } from "./types_listings";
import { ValidateListingParams, validateListingSchedule } from "./validation";

export * from "./discovery";

const logger = createLogger(ModuleType.Controller, "LISTINGS");

const MAX_LIST_RANGE_DAYS = 30;

async function findCookListing(cookId: string, listingId: string) {
  const listing = await ListingEntity.findOneBy({ id: listingId, cookId });
  if (!listing) throw new RouteError(errors.LISTING_NOT_FOUND, 404);
  return listing;
}

export async function getListing(cookId: string, listingId: string) {
  const [listing, timezone] = await Promise.all([
    findCookListing(cookId, listingId),
    getCookTimezone(cookId),
  ]);
  return { ...listing, timezone };
}

export async function createListing(cookId: string, input: CreateListingInput) {
  const dish = await getCookDish(cookId, input.dishId);
  if (dish.status !== DishStatus.ACTIVE) {
    throw new RouteError(errors.DISH_ARCHIVED, 409);
  }
  const timezone = await getCookTimezone(cookId);
  const schedule = {
    deliveryDate: startOfDate(input.deliveryDate, timezone),
    orderDeadline: localDateTime(input.orderDeadline, timezone),
    pickupWindowStart: localDateTime(input.pickupWindowStart, timezone),
    pickupWindowEnd: localDateTime(input.pickupWindowEnd, timezone),
  };

  const existing = await ListingEntity.findOneBy({
    dishId: dish.id,
    deliveryDate: schedule.deliveryDate,
    status: Not(ListingStatus.CANCELLED),
  });
  if (existing) {
    logger.info("listing already exists for dish and date", {
      cookId,
      listingId: existing.id,
    });
    throw new RouteError(errors.LISTING_DUPLICATE, 409);
  }

  ValidateListingParams({ ...input, ...schedule }, timezone);

  try {
    const listing = await ListingEntity.save({
      dishId: dish.id,
      cookId,
      ...schedule,
      price:
        input.price !== undefined ? toMoney(input.price) : dish.defaultPrice,
      currency: dish.currency,
      maxPortion: input.maxPortion,
      maxPortionsPerOrder: input.maxPortionsPerOrder,
    });
    logger.info("listing draft created", { cookId, listingId: listing.id });
    return { ...listing, timezone };
  } catch (error: any) {
    if (
      error?.code === "23505" &&
      error?.constraint === "UQ_listings_dish_delivery_date"
    ) {
      throw new RouteError(errors.LISTING_DUPLICATE, 409);
    }
    throw error;
  }
}

export async function getListings({
  cookId,
  startDate,
  endDate,
}: {
  cookId: string;
  startDate?: string;
  endDate?: string;
}) {
  const timezone = await getCookTimezone(cookId);
  const today = moment.tz(timezone).startOf("day");
  const start = startDate
    ? startOfDate(startDate, timezone)
    : today.clone().toDate();

  const end = endDate
    ? startOfDate(endDate, timezone)
    : today.clone().add(MAX_LIST_RANGE_DAYS, "days").toDate();
  const dateDifference = moment
    .tz(end, timezone)
    .diff(moment.tz(start, timezone), "days");

  if (dateDifference < 0 || dateDifference > MAX_LIST_RANGE_DAYS) {
    throw new RouteError(
      {
        message: `end date must be on or after start date and at most ${MAX_LIST_RANGE_DAYS} days later`,
      },
      400,
    );
  }

  const listings = await ListingEntity.createQueryBuilder("listing")
    .where("listing.cook_id = :cookId", { cookId })
    .andWhere("listing.delivery_date BETWEEN :start AND :end", { start, end })
    .orderBy("listing.delivery_date", "ASC")
    .addOrderBy("listing.created_at", "ASC")
    .getMany();
  return { listings, timezone };
}

export async function publishListing(
  cookId: string,
  listingId: string,
  version: number,
) {
  const listing = await findCookListing(cookId, listingId);
  if (listing.status !== ListingStatus.DRAFT) {
    throw new RouteError(
      { message: "only listings in draft can be published" },
      409,
    );
  }
  if (listing.version !== version) {
    throw new RouteError(errors.COMMON_CONFLICT, 409);
  }

  const timezone = await getCookTimezone(cookId);
  const now = new Date();
  await validateListingSchedule({
    deliveryDate: listing.deliveryDate,
    orderDeadline: listing.orderDeadline,
    timezone,
    now,
  });

  const { affected } = await ListingEntity.createQueryBuilder()
    .update(ListingEntity)
    .set({
      status: ListingStatus.OPEN,
      publishedAt: now,
      version: () => "version + 1",
    })
    .where(
      "id = :listingId AND cook_id = :cookId AND version = :version AND status = :status",
      {
        listingId,
        cookId,
        version,
        status: ListingStatus.DRAFT,
      },
    )
    .execute();
  if (!affected) {
    logger.info("listing publish lost a race", { cookId, listingId, version });
    throw new RouteError(errors.COMMON_CONFLICT, 409);
  }

  logger.info("listing published", { cookId, listingId });
  return { ...(await findCookListing(cookId, listingId)), timezone };
}

export async function updateListing(params: ListingPatch) {
  const {
    cookId,
    listingId,
    version,
    deliveryDate,
    orderDeadline,
    pickupWindowStart,
    pickupWindowEnd,
    price,
    maxPortion,
    maxPortionsPerOrder,
  } = params;
  const listing = await findCookListing(cookId, listingId);
  if (listing.version !== version) {
    throw new RouteError(errors.COMMON_CONFLICT, 409);
  }
  if (listing.status !== ListingStatus.DRAFT) {
    throw new RouteError(errors.LISTING_NOT_DRAFT, 409);
  }
  const timezone = await getCookTimezone(cookId);
  const changes = {
    deliveryDate: startOfDate(deliveryDate, timezone),
    orderDeadline: localDateTime(orderDeadline, timezone),
    pickupWindowStart: localDateTime(pickupWindowStart, timezone),
    pickupWindowEnd: localDateTime(pickupWindowEnd, timezone),
    price: toMoney(price),
  };

  ValidateListingParams({ ...params, ...changes }, timezone);

  let affected: number | undefined;
  try {
    ({ affected } = await ListingEntity.createQueryBuilder()
      .update(ListingEntity)
      .set({
        ...changes,
        maxPortion,
        maxPortionsPerOrder,
        version: () => "version + 1",
      })
      .where(
        "id = :listingId AND cook_id = :cookId AND version = :version AND status = :status",
        {
          listingId,
          cookId,
          version,
          status: listing.status,
        },
      )
      .execute());
  } catch (error: any) {
    if (
      error?.code === "23505" &&
      error?.constraint === "UQ_listings_dish_delivery_date"
    ) {
      throw new RouteError(errors.LISTING_DUPLICATE, 409);
    }
    throw error;
  }
  if (!affected) {
    logger.info("listing update lost a race", { cookId, listingId, version });
    throw new RouteError(errors.COMMON_CONFLICT, 409);
  }

  logger.info("listing updated", params);
  return { ...(await findCookListing(cookId, listingId)), timezone };
}
