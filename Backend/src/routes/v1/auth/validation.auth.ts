import Joi from "joi";

export const emailSignUpSchema = Joi.object({
  firstName: Joi.string().trim().max(255).required(),
  lastName: Joi.string().trim().max(255).required(),
  email: Joi.string().email().lowercase().trim().required(),
  phone: Joi.string()
    .trim()
    .pattern(/^\+?[0-9]{7,15}$/)
    .required(),
});

export const emailLoginSchema = Joi.object({
  email: Joi.string().email().lowercase().trim().required(),
});
