import Joi from "joi";
import { PaymentMethod } from "models/walletFunding/wallet_funding.types";

export const fundWalletSchema = Joi.object({
  amount: Joi.number().integer().positive().required(),
  paymentMethod: Joi.string()
    .valid(PaymentMethod.CARD, PaymentMethod.USSD)
    .required(),
});
