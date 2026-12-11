import Joi from "joi";
import { IdDocumentType } from "models/kyc/kyc.types";

const uploadUrl = Joi.string().trim().uri({ scheme: ["https"] }).max(2048);

export const identitySessionSchema = Joi.object({
  docType: Joi.string()
    .valid(...Object.values(IdDocumentType))
    .required(),
});

export const kitchenPhotosSchema = Joi.object({
  kitchenPhotoUrls: Joi.array().items(uploadUrl).max(3).required(),
});
