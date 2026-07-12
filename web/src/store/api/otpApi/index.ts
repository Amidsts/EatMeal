import { baseApi } from "../baseApi";

export const otpApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    resendOtp: builder.mutation<ResendOtpResponse, ResendOtpPayload>({
      query: (body) => ({ url: "/otp/resend", method: "POST", body }),
      extraOptions: {
        skipAuth: true,
        mock: () => ({ message: "OTP code has been sent to your email (mock)" }),
      },
    }),
    verifyOtp: builder.mutation<VerifyOtpResponse, VerifyOtpPayload>({
      query: (body) => ({ url: "/otp/auth/verify", method: "POST", body }),
      extraOptions: {
        skipAuth: true,
        mock: (args) => {
          const { email } = args.body as VerifyOtpPayload;
          return {
            isOtpVerified: true,
            user: {
              id: "mock-user-id",
              email,
              fullName: null,
              isComplete: false,
              role: "USER",
            },
          };
        },
      },
    }),
  }),
});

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

export const { useResendOtpMutation, useVerifyOtpMutation } = otpApi;
