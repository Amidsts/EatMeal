import Joi from "joi";
import { phoneNumberSchema } from "routes/validations/phone";
import { VehicleType } from "models/address/address.types";

export const updateUserProfileSchema = Joi.object({
  firstName: Joi.string().trim().max(80),
  lastName: Joi.string().trim().max(80),
  phoneNumber: phoneNumberSchema,
}).min(1);

const latitude = Joi.number().min(-90).max(90);
const longitude = Joi.number().min(-180).max(180);
const nullableText = (max: number) => Joi.string().trim().max(max).allow(null, "");

export const addressIdParamSchema = Joi.object({
  addressId: Joi.string().uuid().required(),
});

export const createAddressSchema = Joi.object({
  label: Joi.string().trim().max(40).required(),
  line1: Joi.string().trim().max(160).required(),
  line2: nullableText(160),
  area: Joi.string().trim().max(80).required(),
  city: Joi.string().trim().max(80).required(),
  state: Joi.string().trim().max(80).required(),
  landmark: nullableText(160),
  latitude: latitude.required(),
  longitude: longitude.required(),
  contactPhone: phoneNumberSchema.allow(null),
  deliveryInstructions: Joi.string().trim().max(500).allow(null, ""),
});

export const updateAddressSchema = Joi.object({
  label: Joi.string().trim().max(40),
  line1: Joi.string().trim().max(160),
  line2: nullableText(160),
  area: Joi.string().trim().max(80),
  city: Joi.string().trim().max(80),
  state: Joi.string().trim().max(80),
  landmark: nullableText(160),
  latitude,
  longitude,
  contactPhone: phoneNumberSchema.allow(null),
  deliveryInstructions: Joi.string().trim().max(500).allow(null, ""),
})
  .and("latitude", "longitude")
  .min(1);

export const cookProfileSchema = Joi.object({
  kitchenName: Joi.string().trim().max(120).allow(null),
  bio: Joi.string().trim().max(2000).allow(null, ""),
  cuisineTags: Joi.array().items(Joi.string().trim().max(40)).max(20),
  pickupLine1: Joi.string().trim().max(160).allow(null),
  pickupArea: Joi.string().trim().max(80).allow(null),
  pickupCity: Joi.string().trim().max(80).allow(null),
  pickupState: Joi.string().trim().max(80).allow(null),
  latitude,
  longitude,
  pickupInstructions: Joi.string().trim().max(500).allow(null, ""),
})
  .and("latitude", "longitude")
  .min(1);

export const riderProfileSchema = Joi.object({
  vehicleType: Joi.string()
    .valid(...Object.values(VehicleType))
    .allow(null),
  plateNumber: Joi.string().trim().uppercase().max(20).allow(null),
  serviceCity: Joi.string().trim().max(80).allow(null),
}).min(1);

export const requestEmailChangeSchema = Joi.object({
  newEmail: Joi.string().email().lowercase().trim().max(254).required(),
});

export const verifyEmailChangeSchema = Joi.object({
  newEmail: Joi.string().email().lowercase().trim().max(254).required(),
  code: Joi.string().length(6).pattern(/^[0-9]+$/).required(),
});
