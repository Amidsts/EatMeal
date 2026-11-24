import Joi from "joi";

export const addBankAccountSchema = Joi.object({
  accountNumber: Joi.string()
    .trim()
    .pattern(/^[0-9]{10}$/)
    .required(),
  bankCode: Joi.string().trim().max(20).required(),
});
