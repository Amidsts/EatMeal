import Joi from "joi";
import { OnboardingIntent } from "models/onboardingSteps/onboarding_steps.entity";

export const addFavouriteCookSchema = Joi.object({
  cookId: Joi.string().required(),
});

export const removeFavouriteCookSchema = Joi.object({
  cookId: Joi.string().required(),
});

export const updateUserProfileSchema = Joi.object({
  firstName: Joi.string().trim().max(255),
  lastName: Joi.string().trim().max(255),
  phone: Joi.string()
    .trim()
    .pattern(/^\+?[0-9]{7,15}$/),
  profileImageUrl: Joi.string().uri({ scheme: ["https"] }).max(2048),
}).min(1);

export const setIntentSchema = Joi.object({
  intent: Joi.string()
    .valid(...Object.values(OnboardingIntent))
    .required(),
});
