import { baseApi } from "../baseApi";

export const userApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    completeProfile: builder.mutation<UserProfile, CompleteProfilePayload>({
      query: (body) => ({
        url: "/users/complete-profile",
        method: "POST",
        body,
      }),
      invalidatesTags: ["User"],
    }),
    getProfile: builder.query<UserProfile, void>({
      query: () => ({ url: "/users/me", method: "GET" }),
      providesTags: ["User"],
    }),
    addFavouriteCook: builder.mutation<{ message: string }, string>({
      query: (cookId) => ({
        url: `/users/add-favourite-cook/${cookId}`,
        method: "GET",
      }),
      invalidatesTags: ["User"],
    }),
    removeFavouriteCook: builder.mutation<{ message: string }, string>({
      query: (cookId) => ({
        url: `/users/remove-favourite-cook/${cookId}`,
        method: "GET",
      }),
      invalidatesTags: ["User"],
    }),
  }),
});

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

export const {
  useCompleteProfileMutation,
  useGetProfileQuery,
  useAddFavouriteCookMutation,
  useRemoveFavouriteCookMutation,
} = userApi;