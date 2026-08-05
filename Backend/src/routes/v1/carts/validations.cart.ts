import Joi from "joi";

export const updateCartSchema = Joi.object({
  items: Joi.array()
    .items(
      Joi.object({
        mealId: Joi.string().required(),
        quantity: Joi.number().integer().min(0).required(),
      }),
    )
    .min(1)
    .required(),
});

export const getMealFromCartSchema = Joi.object({
  mealId: Joi.string().required(),
});