import Joi from "joi";
import { OnboardingIntent } from "controllers/onboarding/types_onboarding";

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

export const completeOnboardingSchema = Joi.object({
  intent: Joi.string()
    .valid(...Object.values(OnboardingIntent))
    .required(),
  cookApplication: Joi.when("intent", {
    is: OnboardingIntent.COOK,
    then: Joi.object({
      kitchenName: Joi.string().trim().max(255).required(),
    }).required(),
    otherwise: Joi.forbidden(),
  }),
  riderApplication: Joi.when("intent", {
    is: OnboardingIntent.RIDER,
    then: Joi.object({
      plateNumber: Joi.string().trim().max(20).required(),
    }).required(),
    otherwise: Joi.forbidden(),
  }),
});
