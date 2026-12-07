export interface JwtTokenPayload {
  data: { userId: string; sessionId?: string };
  audience?: JwtTokenAudience;
  secret?: string;
}

export enum JwtTokenAudience {
  WEB_USERS = "web-users",
  APP_USERS = "app-users",
  REFRESH_TOKEN = "refresh-token",
}

export enum UserStatus {
  EMAIL_UNVERIFIED = "EMAIL_UNVERIFIED",
  ROLE_PENDING = "ROLE_PENDING",
  PENDING_VERIFICATION = "PENDING_VERIFICATION",
  ACTIVE = "ACTIVE",
  SUSPENDED = "SUSPENDED",
  DEACTIVATED = "DEACTIVATED",
}

export enum ClientPlatform {
  ANDROID = "ANDROID",
  IOS = "IOS",
  WEB = "WEB",
}

export enum UserRole {
  CUSTOMER = "CUSTOMER",
  COOK = "COOK",
  RIDER = "RIDER",
  ADMIN = "ADMIN",
  SYSTEM = "SYSTEM",
}

export type KitchenInput = {
  kitchenName?: string;
  kitchenPhotoUrls?: string[];
};
