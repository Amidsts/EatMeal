import { apiClient } from "./client";

export const userService = {
  completeProfile: (payload: CompleteProfilePayload) =>
    apiClient<UserProfile>("/users/complete-profile", {
      method: "POST",
      body: payload,
    }),

  getProfile: () =>
    apiClient<UserProfile>("/users/me", {
      method: "GET",
    }),

  addFavouriteCook: (cookId: string) =>
    apiClient<{ message: string }>(`/users/add-favourite-cook/${cookId}`, {
      method: "GET",
    }),

  removeFavouriteCook: (cookId: string) =>
    apiClient<{ message: string }>(`/users/remove-favourite-cook/${cookId}`, {
      method: "GET",
    }),
};

export type CompleteProfilePayload = {
  userId: string;
  fullName: string;
  phoneNumber: string;
  countryCode: string;
  lat: number;
  lng: number;
  loginOption: string;
};

export type UserProfile = {
  id: string;
  email: string;
  fullName: string | null;
  isComplete: boolean;
  role: string;
  bio: string | null;
  profileImageUrl: string | null;
  phoneNumber: string | null;
  phoneNumberCountryCode: string | null;
  state: string | null;
  city: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
};