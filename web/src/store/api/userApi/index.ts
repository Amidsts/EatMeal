import { baseApi } from "../baseApi";

export const userApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    completeProfile: builder.mutation<CompleteProfileResponse, CompleteProfilePayload>({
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
};

export type CompleteProfileResponse = {
  accessToken: string;
  user: UserProfile;
};

export const {
  useCompleteProfileMutation,
  useGetProfileQuery,
  useAddFavouriteCookMutation,
  useRemoveFavouriteCookMutation,
} = userApi;

// Dev-only canned responses — used by call sites when useMockData is true, instead of triggering these mutations/queries.
export const mockCompleteProfileResponse = (
  payload: CompleteProfilePayload,
): CompleteProfileResponse => ({
  accessToken: "mock-access-token",
  user: {
    id: payload.userId,
    email: "mock@eatmeal.dev",
    fullName: payload.fullName,
    isComplete: true,
    role: "USER",
    bio: null,
    profileImageUrl: null,
    phoneNumber: payload.phoneNumber,
    phoneNumberCountryCode: payload.countryCode,
  },
});

export const mockUserProfile = (): UserProfile => ({
  id: "mock-user-id",
  email: "mock@eatmeal.dev",
  fullName: "Mock User",
  isComplete: true,
  role: "USER",
  bio: null,
  profileImageUrl: null,
  phoneNumber: null,
  phoneNumberCountryCode: null,
});
