import { apiClient } from "./client";

export const authService = {
  signUp: (payload: AuthPayload) =>
    apiClient("/auth/email/signup", { method: "POST", body: payload, skipAuth: true }),

  signIn: (payload: AuthPayload) =>
    apiClient("/auth/email/login", { method: "POST", body: payload, skipAuth: true }),

  logout: () =>
    apiClient("/auth/logout", { method: "POST" }),
};

export type AuthPayload = {
  email: string;
};

export type AuthResponse = {
  message: string;
};