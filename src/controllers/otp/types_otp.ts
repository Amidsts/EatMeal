export const OTP_CODE_LENGTH = 6;

export enum OtpCodeType {
  NUMERIC = "NUMERIC",
}

/** What a client needs to render the code input and its countdown. */
export type OtpDetails = {
  codeLength: number;
  codeType: OtpCodeType;
  expiresInSeconds: number;
};

export enum OtpPurpose {
  AUTH = "AUTH",
  EMAIL_CHANGE = "EMAIL_CHANGE",
  PAYOUT = "PAYOUT",
  BANK_CHANGE = "BANK_CHANGE",
  ACCOUNT_DELETION = "ACCOUNT_DELETION",
}
