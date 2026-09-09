import Joi from "joi";
import { DeliveryOption } from "models/meal/types_meal_entity";

export const createOrderSchema = Joi.object({
  cartId: Joi.string().required(),
  cookId: Joi.string().required(),
  deliveryOption: Joi.string().valid(Object.values(DeliveryOption)),
  deliveryAddress: Joi.string(),
});

export const getUserOrdersSchema = Joi.object({
  count: Joi.number().integer().min(1).max(100).optional(),
});

export const orderIdParamSchema = Joi.object({
  orderId: Joi.string().required(),
});

export const payOrderSchema = Joi.object({
  orderId: Joi.string().required(),
});
