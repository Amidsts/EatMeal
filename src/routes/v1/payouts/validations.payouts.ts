import Joi from "joi";

export const createPayoutQuoteSchema = Joi.object({
  amount: Joi.number().positive().precision(2).required(),
  linkedAccountId: Joi.string().uuid().required(),
});

export const requestPayoutSchema = Joi.object({
  transferQuoteId: Joi.string().uuid().required(),
  linkedAccountId: Joi.string().uuid().required(),
});
