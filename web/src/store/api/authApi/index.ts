import { baseApi } from "../baseApi";

export const authApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    signUp: builder.mutation<AuthResponse, AuthPayload>({
      query: (body) => ({ url: "/auth/email/signup", method: "POST", body }),
      extraOptions: { skipAuth: true },
    }),
    signIn: builder.mutation<AuthResponse, AuthPayload>({
      query: (body) => ({ url: "/auth/email/login", method: "POST", body }),
      extraOptions: { skipAuth: true },
    }),
    logout: builder.mutation<AuthResponse, void>({
      query: () => ({ url: "/auth/logout", method: "POST" }),
    }),
  }),
});

export type AuthPayload = { email: string };
export type AuthResponse = { message: string };

export const { useSignUpMutation, useSignInMutation, useLogoutMutation } =
  authApi;
