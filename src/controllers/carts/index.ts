import { RouteError } from "configs/errors";
import { getKycStatus } from "controllers/kyc";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { CartEntity } from "models/cart/cart.entity";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { AppDataSource } from "models/datasource";
import { ListingEntity } from "models/listings/listings.entity";
import { ListingStatus } from "models/listings/listings.types";
import { countryTimezone } from "utils/dateTime";
import { errors } from "utils/errors";
import createLogger, { ModuleType } from "utils/logger";
import { addValue, multiplyValue, toMoney } from "utils/money";
import { Currency } from "utils/types";
import { CartCursor, CartGroup } from "./types_carts";

const logger = createLogger(ModuleType.Controller, "CARTS");

const OWNED_BY_CUSTOMER =
  "cart_id IN (SELECT id FROM carts WHERE user_id = :customerId)";

export async function addCartItem({
  customerId,
  listingId,
  quantity,
}: {
  customerId: string;
  listingId: string;
  quantity: number;
}) {
  if (quantity === 0) {
    await CartItemEntity.createQueryBuilder()
      .delete()
      .where(`listing_id = :listingId AND ${OWNED_BY_CUSTOMER}`, {
        listingId,
        customerId,
      })
      .execute();
    logger.info("cart item removed", { customerId, listingId });
    return null;
  }

  await validateCartListing(listingId, quantity);

  await CartEntity.createQueryBuilder()
    .insert()
    .values({ userId: customerId })
    .orIgnore()
    .execute();
  const cart = await CartEntity.findOneByOrFail({ userId: customerId });

  const { identifiers } = await CartItemEntity.upsert(
    { cartId: cart.id, listingId, quantity },
    ["cartId", "listingId"],
  );
  logger.info("cart item set", { customerId, listingId, quantity });
  return { id: identifiers[0].id, cartId: cart.id, listingId, quantity };
}

async function validateCartListing(listingId: string, quantity: number) {
  const listing = await ListingEntity.findOne({
    where: { id: listingId },
    relations: { cook: true },
  });
  if (!listing || listing.status === ListingStatus.DRAFT) {
    throw new RouteError(errors.LISTING_NOT_FOUND, 404);
  }

  const now = new Date();
  if (
    listing.cook.role !== UserRole.COOK ||
    listing.cook.status !== UserStatus.ACTIVE ||
    listing.status !== ListingStatus.OPEN ||
    listing.orderDeadline <= now ||
    listing.deliveryDate <= now
  ) {
    throw new RouteError(errors.LISTING_NOT_OPEN, 422);
  }
  if (!Object.values(Currency).includes(listing.currency)) {
    throw new RouteError(errors.LISTING_CURRENCY_UNSUPPORTED, 422);
  }
  if (quantity > listing.maxPortionsPerOrder) {
    throw new RouteError(errors.ORDER_PORTION_LIMIT_EXCEEDED, 422);
  }
  if (quantity > listing.maxPortion - listing.reservedPortions) {
    throw new RouteError(errors.ORDER_INSUFFICIENT_PORTIONS, 422);
  }

  const { isComplete } = await getKycStatus(listing.cookId);
  if (!isComplete) throw new RouteError(errors.COOK_KYC_INCOMPLETE, 422);
}

export async function getCartItems({
  customerId,
  cursor,
  limit,
}: {
  customerId: string;
  cursor?: string;
  limit: number;
}) {
  const params: unknown[] = [customerId, limit + 1];
  let nextPageFilter = "";
  if (cursor) {
    const { deliveryDate, cookId } = decodeCursor(cursor);
    params.push(new Date(deliveryDate), cookId);
    nextPageFilter = "AND (listing.delivery_date, listing.cook_id) > ($3, $4)";
  }

  const rows: any[] = await AppDataSource.query(
    `WITH customer_items AS (
       SELECT item.id, item.listing_id, item.quantity, listing.delivery_date, listing.cook_id
         FROM carts cart
         JOIN cart_items item ON item.cart_id = cart.id
         JOIN listings listing ON listing.id = item.listing_id
        WHERE cart.user_id = $1 ${nextPageFilter}
     ), page AS (
       SELECT delivery_date, cook_id
         FROM customer_items
        GROUP BY delivery_date, cook_id
        ORDER BY delivery_date, cook_id
        LIMIT $2
     )
     SELECT item.id, item.listing_id, item.quantity, item.delivery_date, item.cook_id,
            listing.price, listing.currency, listing.order_deadline, listing.status,
            listing.max_portion, listing.reserved_portions, listing.max_portions_per_order,
            dish.name AS dish_name, dish.portion_description,
            cook.role AS cook_role, cook.status AS cook_status,
            profile.kitchen_name, profile.kitchen_photo_urls,
            kitchen.country AS kitchen_country
       FROM page
       JOIN customer_items item ON item.delivery_date = page.delivery_date AND item.cook_id = page.cook_id
       JOIN listings listing ON listing.id = item.listing_id
       JOIN dishes dish ON dish.id = listing.dish_id
       JOIN users cook ON cook.id = item.cook_id
       JOIN addresses kitchen ON kitchen.user_id = item.cook_id AND kitchen.type = 'KITCHEN_ADDRESS'
       LEFT JOIN cook_profiles profile ON profile.user_id = item.cook_id
      ORDER BY item.delivery_date, item.cook_id, dish.name, item.id`,
    params,
  );

  const now = new Date();
  const groupsByKey = new Map<string, CartGroup>();
  for (const row of rows) {
    const key = `${row.delivery_date.toISOString()}:${row.cook_id}`;
    let group = groupsByKey.get(key);
    if (!group) {
      group = {
        cook: {
          id: row.cook_id,
          kitchenName: row.kitchen_name ?? null,
          photo: row.kitchen_photo_urls?.[0] ?? null,
        },
        deliveryDate: row.delivery_date,
        timezone: countryTimezone(row.kitchen_country),
        currency: row.currency,
        subtotal: toMoney(0),
        items: [],
      };
      groupsByKey.set(key, group);
    }

    const isOrderable =
      row.status === ListingStatus.OPEN &&
      row.order_deadline > now &&
      row.delivery_date > now &&
      row.cook_role === UserRole.COOK &&
      row.cook_status === UserStatus.ACTIVE;
    const remainingPortions = row.max_portion - row.reserved_portions;
    const availableQuantity = isOrderable
      ? Math.min(remainingPortions, row.max_portions_per_order)
      : 0;
    const lineTotal = multiplyValue(row.price, row.quantity);

    group.subtotal = addValue(group.subtotal, lineTotal);
    group.items.push({
      id: row.id,
      listingId: row.listing_id,
      dishName: row.dish_name,
      portionDescription: row.portion_description,
      quantity: row.quantity,
      unitPrice: toMoney(row.price),
      lineTotal,
      orderDeadline: row.order_deadline,
      maxPortionsPerOrder: row.max_portions_per_order,
      remainingPortions,
      availableQuantity,
      isAvailable: row.quantity <= availableQuantity,
    });
  }

  const allGroups = [...groupsByKey.values()];
  const groups = allGroups.slice(0, limit);
  const last = groups[groups.length - 1];
  const nextCursor =
    allGroups.length > limit
      ? Buffer.from(
          JSON.stringify({
            deliveryDate: last.deliveryDate.toISOString(),
            cookId: last.cook.id,
          } satisfies CartCursor),
        ).toString("base64url")
      : null;
  return { groups, nextCursor };
}

export async function removeCartItem(customerId: string, cartItemId: string) {
  const { affected } = await CartItemEntity.createQueryBuilder()
    .delete()
    .where(`id = :cartItemId AND ${OWNED_BY_CUSTOMER}`, {
      cartItemId,
      customerId,
    })
    .execute();
  if (!affected) throw new RouteError(errors.CART_ITEM_NOT_FOUND, 404);
  logger.info("cart item removed", { customerId, cartItemId });
}

function decodeCursor(cursor: string): CartCursor {
  let payload: Partial<CartCursor> | null;
  try {
    payload = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new RouteError(errors.COMMON_INVALID_CURSOR, 400);
  }
  if (
    typeof payload?.deliveryDate !== "string" ||
    Number.isNaN(Date.parse(payload.deliveryDate)) ||
    typeof payload.cookId !== "string"
  ) {
    throw new RouteError(errors.COMMON_INVALID_CURSOR, 400);
  }
  return payload as CartCursor;
}
