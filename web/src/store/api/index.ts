export { baseApi } from "./baseApi";

export {
  authApi,
  useSignUpMutation,
  useSignInMutation,
  useLogoutMutation,
  mockSignUpResponse,
  mockSignInResponse,
} from "./authApi";
export type { AuthPayload, AuthResponse } from "./authApi";

export {
  otpApi,
  useResendOtpMutation,
  useVerifyOtpMutation,
  mockResendOtpResponse,
  mockVerifyOtpResponse,
} from "./otpApi";
export type { ResendOtpPayload, ResendOtpResponse, VerifyOtpPayload, VerifyOtpResponse } from "./otpApi";

export {
  userApi,
  useCompleteProfileMutation,
  useGetProfileQuery,
  useAddFavouriteCookMutation,
  useRemoveFavouriteCookMutation,
  mockCompleteProfileResponse,
  mockUserProfile,
} from "./userApi";
export type { CompleteProfilePayload, UserProfile, CompleteProfileResponse } from "./userApi";

export { mealsApi, useGetMealsQuery } from "./mealsApi";

export {
  cartApi,
  useGetCartItemsQuery,
  useGetCartItemQuery,
  useUpdateCartItemsMutation,
} from "./cartApi";
export type { CartItemsResponse, CartItemsQueryResponse } from "./cartApi";
