import moment from "moment-timezone";
import { RouteError } from "configs/errors";
import { getNumberConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { errors } from "utils/errors";

export function ValidateListingParams(
  listing: {
    deliveryDate: Date;
    orderDeadline: Date;
    pickupWindowStart: Date;
    pickupWindowEnd: Date;
    maxPortion: number;
    maxPortionsPerOrder: number;
  },
  timezone: string,
) {
  if (listing.pickupWindowStart >= listing.pickupWindowEnd) {
    throw new RouteError(
      { message: "pickup window must start before it ends" },
      400,
    );
  }
  const tomorrow = moment.tz(timezone).startOf("day").add(1, "day");
  if (moment(listing.deliveryDate).isBefore(tomorrow)) {
    throw new RouteError(
      { message: "delivery date must be in the future" },
      400,
    );
  }
  if (moment(listing.orderDeadline).isSameOrBefore(moment())) {
    throw new RouteError(
      { message: "order deadline must be in the future" },
      400,
    );
  }
  if (listing.orderDeadline >= listing.deliveryDate) {
    throw new RouteError(
      { message: "order deadline must be before the delivery date" },
      400,
    );
  }
  const nextDayStart = moment
    .tz(listing.deliveryDate, timezone)
    .add(1, "day")
    .toDate();
  if (
    listing.pickupWindowStart < listing.deliveryDate ||
    listing.pickupWindowEnd > nextDayStart
  ) {
    throw new RouteError(
      { message: "pickup window must fall on the delivery date" },
      400,
    );
  }
  if (listing.maxPortionsPerOrder > listing.maxPortion) {
    throw new RouteError(
      { message: "maxPortionsPerOrder cannot exceed maxPortion" },
      400,
    );
  }
}

export async function validateListingSchedule({
  deliveryDate,
  orderDeadline,
  timezone,
  now,
}: {
  deliveryDate: Date;
  orderDeadline: Date;
  timezone: string;
  now: Date;
}) {
  const [deliveryDaysWindow, orderDeadlineWindowHours] = await Promise.all([
    getNumberConfig(ConfigKeys.DELIVERY_DAYS_WINDOW, 14),
    getNumberConfig(ConfigKeys.ORDER_DEADLINE_WINDOW_HOUR, 2),
  ]);

  const latestDeliveryDate = moment
    .tz(now, timezone)
    .startOf("day")
    .add(deliveryDaysWindow, "days");
  if (moment(deliveryDate).isAfter(latestDeliveryDate)) {
    throw new RouteError(errors.DELIVERY_DATE_OUT_OF_RANGE, 422);
  }

  const minOrderDeadlineDate = moment(now).add(
    orderDeadlineWindowHours,
    "hours",
  );
  if (moment(orderDeadline).isBefore(minOrderDeadlineDate)) {
    throw new RouteError(errors.ORDER_DEADLINE_INVALID, 422);
  }
}
