import Joi from "joi";
import { FeatureFlagKeyType } from "models/featureFlag/feature_flag.types";

export const createFeatureFlagSchema = Joi.object({
  key: Joi.string().required(),
  keyType: Joi.string()
    .valid(...Object.values(FeatureFlagKeyType))
    .required(),
  value: Joi.any().required(),
});

export const featureFlagKeyParamSchema = Joi.object({
  key: Joi.string().required(),
});

export const updateFeatureFlagSchema = Joi.object({
  value: Joi.any().required(),
});
