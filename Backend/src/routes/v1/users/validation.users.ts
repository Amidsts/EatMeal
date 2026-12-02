import Joi from "joi";
import { phoneNumberSchema } from "routes/validations/phone";
import { VehicleType } from "models/address/address.types";

export const updateUserProfileSchema = Joi.object({
  firstName: Joi.string().trim().max(80),
  lastName: Joi.string().trim().max(80),
  phoneNumber: phoneNumberSchema,
}).min(1);


// kitchenName is set by the KYC kitchen step; the pickup address is a
// KITCHEN_ADDRESS linked via PUT /v1/kyc/address
export const cookProfileSchema = Joi.object({
  bio: Joi.string().trim().max(2000).allow(null, ""),
  cuisineTags: Joi.array().items(Joi.string().trim().max(40)).max(20),
  // TODO(kyc): repoint to addresses
  // pickupLine1: Joi.string().trim().max(160).allow(null),
  // pickupArea: Joi.string().trim().max(80).allow(null),
  // pickupCity: Joi.string().trim().max(80).allow(null),
  // pickupState: Joi.string().trim().max(80).allow(null),
  // latitude,
  // longitude,
  // pickupInstructions: Joi.string().trim().max(500).allow(null, ""),
}).min(1);

export const riderProfileSchema = Joi.object({
  vehicleType: Joi.string()
    .valid(...Object.values(VehicleType))
    .allow(null),
  // plate number moved to the KYC vehicle-documents step
  serviceCity: Joi.string().trim().max(80).allow(null),
}).min(1);

export const requestEmailChangeSchema = Joi.object({
  newEmail: Joi.string().email().lowercase().trim().max(254).required(),
});

export const verifyEmailChangeSchema = Joi.object({
  newEmail: Joi.string().email().lowercase().trim().max(254).required(),
  code: Joi.string().length(6).pattern(/^[0-9]+$/).required(),
});
