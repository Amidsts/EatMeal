import Joi from "joi";

export const createQuoteSchema = Joi.object({
  cookId: Joi.string().required(),
  items: Joi.array()
    .items(
      Joi.object({
        listingId: Joi.string().uuid().required(),
        quantity: Joi.number().integer().min(1).max(1_000).required(),
      }),
    )
    .min(1)
    .max(20)
    .unique("listingId")
    .required(),
});
