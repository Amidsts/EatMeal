import Joi from "joi";
import { parsePhoneNumberFromString } from "libphonenumber-js";

export const phoneNumberSchema = Joi.string()
  .trim()
  .custom((value: string, helpers) => {
    const parsed = parsePhoneNumberFromString(value, "NG");
    if (!parsed || !parsed.isValid()) return helpers.error("any.invalid");
    return parsed.number;
  }, "E.164 phone number")
  .messages({ "any.invalid": "phoneNumber must be a valid phone number" });
