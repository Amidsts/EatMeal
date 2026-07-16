import Joi from "joi";

export const updateCartSchema = Joi.object({
  mealId: Joi.string().required(),
  quantity: Joi.number().integer().min(0).required(),
});

export const getMealFromCartSchema = Joi.object({
  mealId: Joi.string().required(),
});