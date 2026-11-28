import Joi from "joi";

export const userIdParamSchema = Joi.object({
  id: Joi.string().uuid().required(),
});

export const configKeyParamSchema = Joi.object({
  key: Joi.string().max(120).required(),
});

export const updateConfigSchema = Joi.object({
  key: Joi.string().max(120).required(),
  value: Joi.any().required(),
});
