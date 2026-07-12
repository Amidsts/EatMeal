import { baseApi } from "../baseApi";

export const userApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    completeProfile: builder.mutation<CompleteProfileResponse, CompleteProfilePayload>({
      query: (body) => ({
        url: "/users/complete-profile",
        method: "POST",
        body,
      }),
      extraOptions: {
        mock: (args) => {
          const body = args.body as CompleteProfilePayload;
          return {
            accessToken: "mock-access-token",
            user: {
              id: body.userId,
              email: "mock@eatmeal.dev",
              fullName: body.fullName,
              isComplete: true,
              role: "USER",
              bio: null,
              profileImageUrl: null,
              phoneNumber: body.phoneNumber,
              phoneNumberCountryCode: body.countryCode,
            },
          };
        },
      },
      invalidatesTags: ["User"],
    }),
    getProfile: builder.query<UserProfile, void>({
      query: () => ({ url: "/users/me", method: "GET" }),
      extraOptions: {
        mock: () => ({
          id: "mock-user-id",
          email: "mock@eatmeal.dev",
          fullName: "Mock User",
          isComplete: true,
          role: "USER",
          bio: null,
          profileImageUrl: null,
          phoneNumber: null,
          phoneNumberCountryCode: null,
        }),
      },
      providesTags: ["User"],
    }),
    addFavouriteCook: builder.mutation<{ message: string }, string>({
      query: (cookId) => ({
        url: `/users/add-favourite-cook/${cookId}`,
        method: "GET",
      }),
      extraOptions: { mock: () => ({ message: "Cook added to favourites (mock)" }) },
      invalidatesTags: ["User"],
    }),
    removeFavouriteCook: builder.mutation<{ message: string }, string>({
      query: (cookId) => ({
        url: `/users/remove-favourite-cook/${cookId}`,
        method: "GET",
      }),
      extraOptions: { mock: () => ({ message: "Cook removed from favourites (mock)" }) },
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
