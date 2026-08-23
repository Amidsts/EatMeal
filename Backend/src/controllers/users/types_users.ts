export interface JwtTokenPayload {
  data: { userId: string; role?: string; tokenId?: string };
  expiresIn?: string;
  audience?: JwtTokenAudience;
  secret?: string;
}

export enum JwtTokenAudience {
  WEB_USER = "web-user",
  APP_USER = "app-user",
  REFRESH_TOKEN = "refresh-token",
}
export enum UserRole {
  CUSTOMER = "CUSTOMER",
  ADMIN = "ADMIN",
  COOK = "COOK",
  RIDER = "RIDER"
}
