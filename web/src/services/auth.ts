import { apiClient } from "./client";

export const authService = {
  signUp: (payload: AuthPayload) =>
    apiClient("/auth/signup", {
      method: "POST",
      body: payload,
    }),

  signIn: (payload: AuthPayload) =>
    apiClient("/auth/signin", {
      method: "POST",
      body: payload
    }),
};

export type AuthPayload = {
  email: string;
};