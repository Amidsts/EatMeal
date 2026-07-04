import { apiClient } from "./client";

export const otpService = {
  resend: (payload: ResendOtpPayload) =>
    apiClient<ResendOtpResponse>("/otp/resend", {
      method: "POST",
      body: payload,
      skipAuth: true,
    }),

  verify: (payload: VerifyOtpPayload) =>
    apiClient<VerifyOtpResponse>("/otp/auth/verify", {
      method: "POST",
      body: payload,
      skipAuth: true,
    }),
};

export type ResendOtpPayload = { email: string };
export type ResendOtpResponse = { message: string };

export type VerifyOtpPayload = { email: string; code: string };
export type VerifyOtpResponse = {
  isOtpVerified: boolean;
  accessToken?: string;
  user?: {
    id: string;
    email: string;
    fullName: string | null;
    isComplete: boolean;
    role: string;
  };
};
