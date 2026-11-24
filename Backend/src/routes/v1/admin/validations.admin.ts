import Joi from "joi";

export const userIdParamSchema = Joi.object({
  id: Joi.string().uuid().required(),
});
