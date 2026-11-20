import Joi from "joi";
import { PaymentMethod } from "models/walletFunding/wallet_funding.types";

export const fundWalletSchema = Joi.object({
  amount: Joi.number().integer().positive().required(),
  paymentMethod: Joi.string()
    .valid(PaymentMethod.CARD, PaymentMethod.USSD)
    .required(),
});

export const walletFundingIdParamSchema = Joi.object({
  walletFundingId: Joi.string().uuid().required(),
});

export const resolveWalletFundingSchema = Joi.object({
  userId: Joi.string().trim().required(),
});

export const refundWalletFundingSchema = Joi.object({
  recipientCode: Joi.string().trim().required(),
});
