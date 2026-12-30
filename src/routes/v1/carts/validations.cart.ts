import Joi from "joi";

export const addCartItemSchema = Joi.object({
  listingId: Joi.string().uuid().required(),
  quantity: Joi.number().integer().min(0).max(1_000).required(),
});

export const getCartItemsSchema = Joi.object({
  cursor: Joi.string().max(512),
  limit: Joi.number().integer().min(1).max(50).default(20),
});

export const cartItemIdParamSchema = Joi.object({
  cartItemId: Joi.string().uuid().required(),
});
