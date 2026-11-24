export interface JwtTokenPayload {
  data: { userId: string; role?: string; sessionId?: string };
  expiresIn?: string;
  audience?: JwtTokenAudience;
  secret?: string;
}

export enum JwtTokenAudience {
  WEB_USERS = "web-users",
  APP_USERS = "app-users",
  REFRESH_TOKEN = "refresh-token",
}
export enum UserRole {
  CUSTOMER = "CUSTOMER",
  COOK = "COOK",
  RIDER = "RIDER",
  ADMIN = "ADMIN",
  SYSTEM = "SYSTEM",
}
