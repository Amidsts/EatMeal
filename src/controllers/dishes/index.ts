import { RouteError } from "configs/errors";
import { DishEntity } from "models/dishes/dishes.entity";
import { DishStatus } from "models/dishes/dishes.types";
import { ListingStatus } from "models/listings/listings.types";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { toMoney } from "utils/money";
import { DishInput } from "./types_dishes";

const logger = createLogger(ModuleType.Controller, "DISHES");

/** Published listing statuses whose orders are still being fulfilled. */
const DISH_LOCKING_LISTING_STATUSES = [
  ListingStatus.OPEN,
  ListingStatus.SOLD_OUT,
  ListingStatus.CLOSED,
];

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listCookDishes({
  cookId,
  cursor,
  limit,
}: {
  cookId: string;
  cursor?: string;
  limit: number;
}) {
  const query = DishEntity.createQueryBuilder("dish")
    .where("dish.cook_id = :cookId", { cookId })
    .orderBy("dish.created_at", "DESC")
    .addOrderBy("dish.id", "DESC")
    .limit(limit + 1);

  if (cursor) {
    let cursorPayload: { createdAt?: unknown; id?: unknown };
    try {
      cursorPayload = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    } catch {
      throw new RouteError(errors.COMMON_INVALID_CURSOR, 400);
    }
    const createdAt = new Date(cursorPayload?.createdAt as string);
    if (
      typeof cursorPayload?.id !== "string" ||
      !UUID_PATTERN.test(cursorPayload.id) ||
      Number.isNaN(createdAt.getTime())
    ) {
      throw new RouteError(errors.COMMON_INVALID_CURSOR, 400);
    }
    query.andWhere("(dish.created_at, dish.id) < (:createdAt, :id)", {
      createdAt,
      id: cursorPayload.id,
    });
  }

  const rows = await query.getMany();
  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  const nextCursor =
    rows.length > limit
      ? Buffer.from(
          JSON.stringify({ createdAt: last.createdAt.toISOString(), id: last.id }),
        ).toString("base64url")
      : null;
  return { items, nextCursor };
}

export async function getCookDish(cookId: string, dishId: string) {
  const dish = await DishEntity.findOneBy({ id: dishId, cookId });
  if (!dish) throw new RouteError(errors.DISH_NOT_FOUND, 404);
  return dish;
}

export async function updateDish(
  cookId: string,
  dishId: string,
  patch: Partial<DishInput>,
) {
  const { defaultPrice, ...rest } = patch;
  // Listings read name, description, tags etc. live from the dish, so a dish
  // customers have already ordered through a published listing is frozen. The
  // check sits in the UPDATE itself, so it uses the rows as they are at write time.
  const { affected } = await DishEntity.createQueryBuilder()
    .update(DishEntity)
    .set({
      ...rest,
      ...(defaultPrice !== undefined && {
        defaultPrice: toMoney(defaultPrice),
      }),
    })
    .where("id = :dishId AND cook_id = :cookId AND status = :active", {
      dishId,
      cookId,
      active: DishStatus.ACTIVE,
    })
    .andWhere(
      `NOT EXISTS (
        SELECT 1 FROM listings
        WHERE listings.dish_id = dishes.id
          AND listings.status IN (:...orderedStatuses)
          AND listings.reserved_portions > 0
      )`,
      { orderedStatuses: DISH_LOCKING_LISTING_STATUSES },
    )
    .execute();

  // 0 rows: missing / another cook's (getCookDish throws 404), archived, or locked by orders.
  const dish = await getCookDish(cookId, dishId);
  if (!affected) {
    if (dish.status !== DishStatus.ACTIVE) {
      logger.info("dish update rejected, dish archived", { cookId, dishId });
      throw new RouteError(errors.DISH_ARCHIVED, 409);
    }
    logger.info("dish update rejected, published listing has orders", { cookId, dishId });
    throw new RouteError(errors.DISH_HAS_ACTIVE_ORDERS, 409);
  }

  logger.info("dish updated", { cookId, dishId, fields: Object.keys(patch) });
  return dish;
}
