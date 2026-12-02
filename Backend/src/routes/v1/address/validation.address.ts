import Joi from "joi";

export const addressSchema = Joi.object({
  street: Joi.string().trim().max(160).required(),
  city: Joi.string().trim().max(80).required(),
  state: Joi.string().trim().max(80).required(),
  country: Joi.string().trim().max(80).required(),
  latitude: Joi.number().min(-90).max(90).required(),
  longitude: Joi.number().min(-180).max(180).required(),
  formattedAddress: Joi.string().trim().max(500).required(),
});
