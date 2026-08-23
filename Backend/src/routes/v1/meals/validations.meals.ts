import Joi from "joi";
import { QuantityUnit } from "models/meal/types_meal_entity";
import { Currency } from "utils/types";

export const eatMealSchema = Joi.object({
  mealId: Joi.string().required(),
});

export const getMealsByCookIdSchema = Joi.object({
  limit: Joi.number().optional(),
  page: Joi.number().optional(),
  cookId: Joi.string().optional(),
});

export const getMealsSchema = Joi.object({
  limit: Joi.number().optional(),
  page: Joi.number().optional(),
});

export const addAMealByCookIdSchema = Joi.object({
  mealName: Joi.string().required(),
  description: Joi.string().required(),
  category: Joi.string().required(),
  price: Joi.number().required(),
  currency: Joi.string().valid(...Object.values(Currency)).optional(),
  quantityValue: Joi.number().required(),
  quantityUnit: Joi.string().valid(...Object.values(QuantityUnit)).required(),
  imageUrl: Joi.string().uri().optional(),
  availableDate: Joi.date().iso().required(),
  maxOrders: Joi.number().required(),
  orderDeadline: Joi.date().iso().required(),
  // a meal no longer declares pickup vs delivery, or a delivery fee — the customer
  // picks a delivery option at checkout (see createOrderSchema) and the fee is fixed
  pickupAddress: Joi.string().optional(),
});

export const imageUploadSchema = Joi.object({
  publicId: Joi.string().optional(),
});
