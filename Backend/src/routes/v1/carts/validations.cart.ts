import Joi from "joi";

export const updateCartSchema = Joi.object({
  items: Joi.array()
    .items(
      Joi.object({
        mealId: Joi.string().uuid().required(),
        quantity: Joi.number().integer().min(0).max(100).required(),
      }),
    )
    .min(1)
    .max(50)
    .required(),
});

export const getMealFromCartSchema = Joi.object({
  mealId: Joi.string().uuid().required(),
});