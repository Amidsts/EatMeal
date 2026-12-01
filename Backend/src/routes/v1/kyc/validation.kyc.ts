import Joi from "joi";
import {
  GovernmentIdType,
  KycStatus,
} from "models/kycSubmission/kyc_submission.types";
import { VehicleType } from "models/address/address.types";

export const governmentDocumentSchema = Joi.object({
  governmentIdType: Joi.string()
    .valid(...Object.values(GovernmentIdType))
    .required(),
  governmentIdNumber: Joi.string().trim().min(4).max(40).required(),
});

export const selfieSchema = Joi.object({
  mediaId: Joi.string().uuid().required(),
});

export const kitchenPhotoSchema = Joi.object({
  mediaIds: Joi.array()
    .items(Joi.string().uuid())
    .min(1)
    .max(10)
    .unique()
    .required(),
});

export const pickupAddressSchema = Joi.object({
  pickupAddress: Joi.string().trim().max(255).required(),
});

export const vehicleTypeSchema = Joi.object({
  vehicleType: Joi.string()
    .valid(...Object.values(VehicleType))
    .required(),
});

export const plateNumberSchema = Joi.object({
  plateNumber: Joi.string().trim().uppercase().max(20).required(),
});

export const submissionIdParamSchema = Joi.object({
  submissionId: Joi.string().uuid().required(),
});

export const listKycSubmissionsQuerySchema = Joi.object({
  status: Joi.string().valid(...Object.values(KycStatus)),
  page: Joi.number().integer().min(1),
  per_page: Joi.number().integer().min(1).max(100),
});

export const rejectKycSubmissionSchema = Joi.object({
  note: Joi.string().trim().max(1000).required(),
});
