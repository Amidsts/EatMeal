import Joi from "joi";
import { OTP_CODE_LENGTH } from "controllers/otp/types_otp";
import { ClientPlatform } from "controllers/users/types_users";
import { phoneNumberSchema } from "routes/validations/phone";

const emailSchema = Joi.string().email().lowercase().trim().max(254);
const otpCodeSchema = Joi.string().length(OTP_CODE_LENGTH).pattern(/^[0-9]+$/);

export const deviceSchema = Joi.object({
  deviceId: Joi.string().trim().max(128).required(),
  deviceName: Joi.string().trim().max(120),
  platform: Joi.string()
    .valid(...Object.values(ClientPlatform))
    .required(),
  appVersion: Joi.string().trim().max(20),
});

export const signUpSchema = Joi.object({
  firstName: Joi.string().trim().max(80).required(),
  lastName: Joi.string().trim().max(80).required(),
  email: emailSchema.required(),
  phoneNumber: phoneNumberSchema.required(),
});

export const emailOnlySchema = Joi.object({
  email: emailSchema.required(),
});

export const verifyOtpSchema = Joi.object({
  email: emailSchema.required(),
  code: otpCodeSchema.required(),
  device: deviceSchema.required(),
});

export const refreshTokenSchema = Joi.object({
  refreshToken: Joi.string().trim().max(128),
});

export const invitationTokenParamSchema = Joi.object({
  token: Joi.string().trim().max(128).required(),
});

export const acceptInvitationSchema = Joi.object({
  token: Joi.string().trim().max(128).required(),
  firstName: Joi.string().trim().max(80).required(),
  lastName: Joi.string().trim().max(80).required(),
  phoneNumber: phoneNumberSchema.required(),
  device: deviceSchema.required(),
});

export const selectRoleSchema = Joi.object({
  role: Joi.string().trim().uppercase().required(),
});
