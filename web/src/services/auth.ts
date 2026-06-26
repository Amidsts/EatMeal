import { apiClient } from "./client";

export const authService = {
  signUp: (payload: AuthPayload) =>
    apiClient<AuthResponse>("/auth/signup", {
      method: "POST",
      body: payload,
    }),

  signIn: (payload: AuthPayload) =>
    apiClient<AuthResponse>("/auth/signin", {
      method: "POST",
      body: payload
    }),
};

export type AuthPayload = {
  email: string;
};

export type AuthResponse = {
  token: string;
  user: {
    id: string;
    email: string;
  };
};