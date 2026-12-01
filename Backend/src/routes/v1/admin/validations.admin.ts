import { InvitationStatus } from "models/adminInvitation/admin_invitation.entity";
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

export const createInvitationSchema = Joi.object({
  email: Joi.string().email().lowercase().trim().max(254).required(),
});

export const invitationIdParamSchema = Joi.object({
  invitationId: Joi.string().uuid().required(),
});

export const listInvitationsQuerySchema = Joi.object({
  status: Joi.string().valid(...Object.values(InvitationStatus)),
  page: Joi.number().integer().min(1),
  per_page: Joi.number().integer().min(1).max(100),
});
