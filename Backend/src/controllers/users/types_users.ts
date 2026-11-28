export interface JwtTokenPayload {
  data: { userId: string; sessionId?: string };
  expiresIn?: string;
  audience?: JwtTokenAudience;
  secret?: string;
}

export enum JwtTokenAudience {
  WEB_USERS = "web-users",
  APP_USERS = "app-users",
  REFRESH_TOKEN = "refresh-token",
}
export enum UserStatus {
  ACTIVE = "ACTIVE",
  SUSPENDED = "SUSPENDED",
  DEACTIVATED = "DEACTIVATED",
}

export enum UserRole {
  CUSTOMER = "CUSTOMER",
  COOK = "COOK",
  RIDER = "RIDER",
  ADMIN = "ADMIN",
  SYSTEM = "SYSTEM",
}
