import { RouteError } from "configs/errors";
import { DishEntity } from "models/dishes/dishes.entity";
import { DishStatus } from "models/dishes/dishes.types";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { toMoney } from "utils/money";
import { DishInput } from "./types_dishes";

const logger = createLogger(ModuleType.Controller, "DISHES");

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
  if (!dish) throw new RouteError(errors.CATALOG_DISH_NOT_FOUND, 404);
  return dish;
}

export async function updateDish(
  cookId: string,
  dishId: string,
  patch: Partial<DishInput>,
) {
  const { defaultPrice, ...rest } = patch;
  const { affected } = await DishEntity.update(
    { id: dishId, cookId, status: DishStatus.ACTIVE },
    {
      ...rest,
      ...(defaultPrice !== undefined && {
        defaultPrice: toMoney(defaultPrice),
      }),
    },
  );

  const dish = await getCookDish(cookId, dishId);
  if (!affected) {
    logger.info("dish update rejected, dish archived", { cookId, dishId });
    throw new RouteError(errors.CATALOG_DISH_ARCHIVED, 409);
  }

  logger.info("dish updated", { cookId, dishId, fields: Object.keys(patch) });
  return dish;
}
