import { UserEntity } from "models/users/users.entity";

export interface VerifyOtpResponse {
  isOtpVerified: boolean;
  user?: UserEntity;
  accessToken?: string;
  refreshToken?: string;
  refreshTokenExpiresAt?: Date;
}
