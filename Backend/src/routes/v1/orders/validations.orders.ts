import Joi from "joi";
import { DeliveryOption } from "models/meal/types_meal_entity";

const orderId = { orderId: Joi.string().required() };

export const createOrderSchema = Joi.object({
  cartId: Joi.string().required(),
  cookId: Joi.string().required(),
  deliveryOption: Joi.string().valid(Object.values(DeliveryOption)),
  deliveryAddress: Joi.string(),
});

export const getOrdersSchema = Joi.object({
  count: Joi.number().integer().min(1).max(100).optional(),
});

export const orderIdSchema = Joi.object({
  ...orderId
});



