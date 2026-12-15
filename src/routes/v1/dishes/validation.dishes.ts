import Joi from "joi";
import { DietaryTag } from "models/dishes/dishes.types";

const price = Joi.number().positive().precision(2).prefs({ convert: false });
const dietaryTags = Joi.array()
  .items(Joi.string().valid(...Object.values(DietaryTag)))
  .unique();
const allergens = Joi.array().items(Joi.string().trim().min(1).max(60)).max(20).unique();

export const createDishSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required(),
  description: Joi.string().trim().min(1).max(2000).required(),
  portionDescription: Joi.string().trim().min(1).max(120).required(),
  defaultPrice: price.required(),
  dietaryTags: dietaryTags.default([]),
  allergens: allergens.default([]),
});

export const updateDishSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120),
  description: Joi.string().trim().min(1).max(2000),
  portionDescription: Joi.string().trim().min(1).max(120),
  defaultPrice: price,
  dietaryTags,
  allergens,
}).min(1);

export const dishIdParamSchema = Joi.object({
  dishId: Joi.string().uuid().required(),
});

export const listDishesSchema = Joi.object({
  cursor: Joi.string().max(512),
  limit: Joi.number().integer().min(1).max(50).default(20),
});
