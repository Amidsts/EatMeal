import Joi from "joi";

export const createCheckoutQuoteSchema = Joi.object({
  cookId: Joi.string().required(),
  cartItemIds: Joi.array()
    .items(Joi.string().uuid().lowercase().required())
    .min(1)
    .max(20)
    .unique()
    .required(),
});
