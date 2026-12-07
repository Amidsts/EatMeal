import { UserEntity } from "models/users/users.entity";
import { SessionEntity } from "models/session/session.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { ClientPlatform, UserRole, UserStatus } from "controllers/users/types_users";

const DAY_MS = 24 * 60 * 60 * 1000;

export function makeUser(overrides: Partial<UserEntity> = {}): UserEntity {
  return Object.assign(new UserEntity(), {
    id: "user-1",
    email: "ada@example.com",
    firstName: "Ada",
    lastName: "Lovelace",
    phoneNumber: "+2348000000000",
    role: UserRole.CUSTOMER,
    emailVerifiedAt: new Date("2026-01-01T00:00:00Z"),
    status: UserStatus.ACTIVE,
    ...overrides,
  });
}

export function makeSession(
  overrides: Partial<SessionEntity> = {},
): SessionEntity {
  return Object.assign(new SessionEntity(), {
    id: "session-1",
    userId: "user-1",
    deviceId: "device-1",
    platform: ClientPlatform.ANDROID,
    revokedAt: null,
    lastUsedAt: new Date(),
    expiresAt: new Date(Date.now() + 30 * DAY_MS),
    ...overrides,
  });
}

export function makeRefreshToken(
  overrides: Partial<RefreshTokenEntity> = {},
): RefreshTokenEntity {
  return Object.assign(new RefreshTokenEntity(), {
    id: "rt-1",
    value: "hash",
    sessionId: "session-1",
    usedAt: null,
    ...overrides,
  });
}
