import Joi from "joi";

export const riderAvailabilitySchema = Joi.object({
  online: Joi.boolean().required(),
  latitude: Joi.number().min(-90).max(90).required(),
  longitude: Joi.number().min(-180).max(180).required(),
});

export const offerIdParamSchema = Joi.object({
  offerId: Joi.string().uuid().required(),
});

export const deliveryIdParamSchema = Joi.object({
  deliveryId: Joi.string().uuid().required(),
});

export const failDeliverySchema = Joi.object({
  note: Joi.string().trim().min(1).max(500).required(),
});
