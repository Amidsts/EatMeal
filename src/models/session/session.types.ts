export enum SessionRevokeReason {
  SIGNOUT = "SIGNOUT",
  REPLACED = "REPLACED",
  REUSE_DETECTED = "REUSE_DETECTED",
  EXPIRED = "EXPIRED",
  DEACTIVATED = "DEACTIVATED",
}

export type SessionDevice = {
  deviceId: string;
  deviceName?: string
  platform: string;
  appVersion?: string
  ipAddress?: string
  userAgent?: string
};
