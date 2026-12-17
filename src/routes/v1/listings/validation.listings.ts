import Joi from "joi";
import moment from "moment";
import { DATE_FORMAT, LOCAL_DATE_TIME_FORMAT } from "utils/dateTime";

const calendarDate = Joi.string().custom((value: string, helpers) =>
  moment(value, DATE_FORMAT, true).isValid()
    ? value
    : helpers.error("any.invalid"),
);

const localDateTime = Joi.string().custom((value: string, helpers) =>
  moment(value, LOCAL_DATE_TIME_FORMAT, true).isValid()
    ? value
    : helpers.error("any.invalid"),
);

const price = Joi.number().positive().precision(2).prefs({ convert: false });
const maxPortion = Joi.number().integer().min(1).max(10_000);
const maxPortionsPerOrder = Joi.number().integer().min(1).max(1_000);

export const createListingSchema = Joi.object({
  dishId: Joi.string().uuid().required(),
  deliveryDate: calendarDate.required(),
  orderDeadline: localDateTime.required(),
  pickupWindowStart: localDateTime.required(),
  pickupWindowEnd: localDateTime.required(),
  price,
  maxPortion: maxPortion.required(),
  maxPortionsPerOrder: maxPortionsPerOrder.required(),
});

export const updateListingSchema = Joi.object({
  version: Joi.number().integer().min(1).required(),
  deliveryDate: calendarDate.required(),
  orderDeadline: localDateTime.required(),
  pickupWindowStart: localDateTime.required(),
  pickupWindowEnd: localDateTime.required(),
  price: price.required(),
  maxPortion: maxPortion.required(),
  maxPortionsPerOrder: maxPortionsPerOrder.required(),
}).min(2);

export const publishListingSchema = Joi.object({
  version: Joi.number().integer().min(1).required(),
});

export const getListingsSchema = Joi.object({
  startDate: calendarDate,
  endDate: calendarDate,
});

export const listingIdParamSchema = Joi.object({
  listingId: Joi.string().uuid().required(),
});

export const discoverListingsSchema = Joi.object({
  date: calendarDate,
  cursor: Joi.string().max(1024),
  limit: Joi.number().integer().min(1).max(50).default(20),
});
