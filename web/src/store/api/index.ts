export { baseApi } from "./baseApi";

export { authApi, useSignUpMutation, useSignInMutation, useLogoutMutation } from "./authApi";
export type { AuthPayload, AuthResponse } from "./authApi";

export { otpApi, useResendOtpMutation, useVerifyOtpMutation } from "./otpApi";
export type { ResendOtpPayload, ResendOtpResponse, VerifyOtpPayload, VerifyOtpResponse } from "./otpApi";

export {
  userApi,
  useCompleteProfileMutation,
  useGetProfileQuery,
  useAddFavouriteCookMutation,
  useRemoveFavouriteCookMutation,
} from "./userApi";
export type { CompleteProfilePayload, UserProfile } from "./userApi";

export { mealsApi, useGetMealsQuery } from "./mealsApi";
