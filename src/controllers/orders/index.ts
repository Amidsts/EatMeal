import { RouteError } from "configs/errors";
import { getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { getKycStatus } from "controllers/kyc";
import { UserStatus } from "controllers/users/types_users";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { CartItemEntity } from "models/cartItem/cart_item.entity";
import { AppDataSource } from "models/datasource";
import { ListingStatus } from "models/listings/listings.types";
import { CheckoutQuoteEntity } from "models/checkoutQuotes/checkout_quote.entity";
import { In } from "typeorm";
import { countryTimezone } from "utils/dateTime";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { Currency } from "utils/types";
import {
  addValue,
  compareValue,
  multiplyValue,
  calculateValue,
  toMoney,
} from "utils/money";
import {
  CheckoutQuoteItem,
  CheckoutQuoteAddress,
  CheckoutQuoteAmounts,
  CheckoutQuoteConfig,
  CheckoutQuoteItemInput,
} from "./types_orders";

const logger = createLogger(ModuleType.Controller, "ORDERS");

export async function createCheckoutQuote({
  customerId,
  cookId,
  cartItemIds,
}: {
  customerId: string;
  cookId: string;
  cartItemIds: string[];
}) {
  const { isComplete: isKycCompleted } = await getKycStatus(cookId);
  if (!isKycCompleted) throw new RouteError(errors.COOK_KYC_INCOMPLETE, 422);

  const address = await AddressEntity.findOne({
    where: { userId: customerId, type: AddressType.DELIVERY_ADDRESS },
    order: { createdAt: "DESC", id: "DESC" },
  });
  if (!address) throw new RouteError(errors.ADDRESS_NOT_FOUND, 404);

  const cartItems = await CartItemEntity.findBy({
    id: In(cartItemIds),
    cart: { userId: customerId },
  });
  const cartItemsById = new Map(cartItems.map((item) => [item.id, item]));
  const items = cartItemIds.map((cartItemId) => {
    const cartItem = cartItemsById.get(cartItemId);
    if (!cartItem) throw new RouteError(errors.CART_ITEM_NOT_FOUND, 404);
    return { listingId: cartItem.listingId, quantity: cartItem.quantity };
  });

  const checkoutQuoteItems = await prepareCheckoutQuoteItems({
    address,
    cookId,
    items,
  });
  const checkoutQuote = await CheckoutQuoteEntity.save({
    ...checkoutQuoteItems,
    customerId,
    deliveryAddressId: address.id,
  });
  return { checkoutQuoteId: checkoutQuote.id, ...checkoutQuoteItems };
}

export function computeAmounts(
  lines: { unitPrice: string; quantity: number }[],
  roadMeters: number,
  config: CheckoutQuoteConfig,
): CheckoutQuoteAmounts {
  const distanceFee = addValue(
    config.deliveryBaseFee,
    calculateValue(config.deliveryPerKmFee, roadMeters, 1000),
  );
  const deliveryFee =
    compareValue(distanceFee, config.deliveryMinFee) < 0
      ? toMoney(config.deliveryMinFee)
      : compareValue(distanceFee, config.deliveryMaxFee) > 0
        ? toMoney(config.deliveryMaxFee)
        : distanceFee;
  const subtotal = addValue(
    ...lines.map((line) => multiplyValue(line.unitPrice, line.quantity)),
  );
  const serviceFee = toMoney(config.serviceFee);

  return {
    subtotal,
    deliveryFee,
    serviceFee,
    total: addValue(subtotal, deliveryFee, serviceFee),
  };
}

export async function prepareCheckoutQuoteItems({
  address,
  cookId,
  items,
}: {
  address: CheckoutQuoteAddress;
  cookId: string;
  items: CheckoutQuoteItemInput[];
}) {
  let timezone: string;
  try {
    timezone = countryTimezone(address.country);
  } catch {
    logger.info("checkout quote address outside any market", { addressId: address.id });
    throw new RouteError(errors.ADDRESS_NOT_SUPPORTED, 422);
  }

  const [
    deliveryBaseFee,
    deliveryPerKmFee,
    deliveryMinFee,
    deliveryMaxFee,
    maxRoadDistance,
    roadFactorBps,
    serviceFee,
  ] = await Promise.all([
    getNumberConfig(ConfigKeys.PRICING_DELIVERY_BASE_FEE, 500),
    getNumberConfig(ConfigKeys.PRICING_DELIVERY_PER_KM_FEE, 150),
    getNumberConfig(ConfigKeys.PRICING_DELIVERY_MIN_FEE, 500),
    getNumberConfig(ConfigKeys.PRICING_DELIVERY_MAX_FEE, 4_000),
    getNumberConfig(ConfigKeys.MAX_DELIVERY_DISTANCE_M, 20_000),
    getNumberConfig(ConfigKeys.ROAD_FACTOR_BPS, 13_000),
    getNumberConfig(ConfigKeys.PRICING_SERVICE_FEE, 0),
  ]);
  const config: CheckoutQuoteConfig = {
    deliveryBaseFee,
    deliveryPerKmFee,
    deliveryMinFee,
    deliveryMaxFee,
    maxRoadDistance,
    roadFactorBps,
    serviceFee,
  };

  const listingSnapshots: any[] = await AppDataSource.manager.query(
    `SELECT listing.id, listing.cook_id, listing.delivery_date, listing.order_deadline,
            listing.price, listing.currency, listing.max_portion, listing.reserved_portions,
            listing.max_portions_per_order, listing.status,
            cook.status AS cook_status,
            kitchenAddress.country AS kitchen_country, kitchenAddress.state AS kitchen_state,
            ROUND(ST_Distance(
              ST_SetSRID(ST_MakePoint(kitchenAddress.longitude, kitchenAddress.latitude), 4326)::geography,
              ST_SetSRID(ST_MakePoint($2, $3), 4326)::geography
            ))::int AS distance_m
       FROM listings listing
       JOIN users cook ON cook.id = listing.cook_id
       LEFT JOIN addresses kitchenAddress ON kitchenAddress.user_id = listing.cook_id AND kitchenAddress.type = $4
      WHERE listing.id = ANY($1::uuid[])`,
    [
      items.map((item) => item.listingId),
      address.longitude,
      address.latitude,
      AddressType.KITCHEN_ADDRESS,
    ],
  );
  const listingsMap = new Map(
    listingSnapshots.map((snapshot) => [snapshot.id, snapshot]),
  );
  const listings = items.map((item) => {
    const snapshot = listingsMap.get(item.listingId);
    if (!snapshot) throw new RouteError(errors.LISTING_NOT_FOUND, 404);
    return snapshot;
  });

  const [first] = listings;
  if (
    listings.some(
      (l) =>
        l.cook_id !== cookId ||
        new Date(l.delivery_date).getTime() !==
          new Date(first.delivery_date).getTime(),
    )
  ) {
    throw new RouteError(errors.MIXED_COOK_LISTINGS, 422);
  }

  const now = new Date();
  items.forEach((item, index) => {
    const listing = listings[index];
    if (
      listing.status !== ListingStatus.OPEN ||
      new Date(listing.order_deadline) <= now ||
      listing.cook_status !== UserStatus.ACTIVE
    ) {
      throw new RouteError(errors.LISTING_NOT_OPEN, 422);
    }
    if (item.quantity > listing.max_portions_per_order) {
      throw new RouteError(errors.ORDER_PORTION_LIMIT_EXCEEDED, 422);
    }
    if (item.quantity > listing.max_portion - listing.reserved_portions) {
      throw new RouteError(errors.ORDER_INSUFFICIENT_PORTIONS, 422);
    }
  });

  // Same rule as discovery's radius, applied forwards: estimate road distance
  // from the measured straight line.
  //   road = straight x roadFactorBps / 10_000   (13_000 bps = 1.3x)
  // Used for the range check (the cart accepts any listing id, not only ones
  // discovery showed) and for the per-km delivery fee (couriers drive road km).
  const straightLineDistance: number = first.distance_m;
  const roadDistance = Math.round(
    (straightLineDistance * roadFactorBps) / 10_000,
  );
  if (
    first.kitchen_country !== address.country ||
    first.kitchen_state !== address.state ||
    roadDistance > maxRoadDistance
  ) {
    throw new RouteError(errors.PRICING_OUT_OF_RANGE, 422);
  }

  const lines: CheckoutQuoteItem[] = items.map((item, index) => {
    const unitPrice = toMoney(listings[index].price);
    return {
      listingId: item.listingId,
      quantity: item.quantity,
      unitPrice,
      lineTotal: multiplyValue(unitPrice, item.quantity),
    };
  });

  return {
    cookId,
    deliveryDate: new Date(first.delivery_date),
    timezone,
    currency: first.currency as Currency,
    items: lines,
    straightLineDistance,
    roadDistance,
    config,
    ...computeAmounts(lines, roadDistance, config),
  };
}
