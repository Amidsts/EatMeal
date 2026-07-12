import { baseApi } from "../baseApi";

export const authApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    signUp: builder.mutation<AuthResponse, AuthPayload>({
      query: (body) => ({ url: "/auth/email/signup", method: "POST", body }),
      extraOptions: {
        skipAuth: true,
        mock: () => ({ message: "OTP sent to your email (mock)" }),
      },
    }),
    signIn: builder.mutation<AuthResponse, AuthPayload>({
      query: (body) => ({ url: "/auth/email/login", method: "POST", body }),
      extraOptions: {
        skipAuth: true,
        mock: () => ({ message: "OTP sent to your email (mock)" }),
      },
    }),
    logout: builder.mutation<AuthResponse, void>({
      query: () => ({ url: "/auth/logout", method: "POST" }),
      extraOptions: { mock: () => ({ message: "Logged out (mock)" }) },
    }),
  }),
});

export type AuthPayload = { email: string };
export type AuthResponse = { message: string };

export const { useSignUpMutation, useSignInMutation, useLogoutMutation } =
  authApi;
