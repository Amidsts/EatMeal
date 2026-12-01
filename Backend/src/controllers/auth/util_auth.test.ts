import { expect } from "chai";
import sinon from "sinon";
import jwt, { TokenExpiredError } from "jsonwebtoken";
import { createHash } from "crypto";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import {
  ClientPlatform,
  JwtTokenAudience,
  UserRole,
  UserStatus,
} from "controllers/users/types_users";
import { DeviceTokenEntity } from "models/deviceTokens/device_token.entity";
import { SessionRevokeReason } from "models/session/session.types";
import { UserEntity } from "models/users/users.entity";
import { SessionEntity } from "models/session/session.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import {
  generateAccessToken,
  generateRefreshToken,
  getUser,
  hashToken,
  isSessionRevoked,
  prepareLoginToken,
  revokeSessions,
  verifyToken,
} from "./util_auth";
import {
  fakeManager,
  fakeQueryBuilder,
  fakeRepo,
  stubTransaction,
} from "test/helpers/db";
import { makeSession, makeUser } from "test/helpers/fixtures";
import {
  stubConfigDefaults,
  stubRedisPipeline,
} from "test/helpers/stubs";

const SECRET = process.env.JWT_ACCESS_TOKEN_SECRET!;
const DAY_MS = 24 * 60 * 60 * 1000;

describe("Auth helpers for tokens, sessions and user lookup", () => {
  describe("generateAccessToken() signs a JWT access token", () => {
    beforeEach(() => stubConfigDefaults());

    it("should sign with HS256, issuer eatMeal, the web-users audience and a 15 minute default expiry", async () => {
      const token = await generateAccessToken({
        data: { userId: "u1", sessionId: "s1" },
      });
      const decoded = jwt.decode(token, { complete: true }) as jwt.Jwt;
      const payload = decoded.payload as jwt.JwtPayload;

      expect(decoded.header.alg).to.equal("HS256");
      expect(payload.iss).to.equal("eatMeal");
      expect(payload.aud).to.equal(JwtTokenAudience.WEB_USERS);
      expect(payload.exp! - payload.iat!).to.equal(15 * 60);
      expect(payload).to.include({ userId: "u1", sessionId: "s1" });
    });
  });

  describe("verifyToken() verifies a JWT access token", () => {
    beforeEach(() => stubConfigDefaults());

    it("should return the payload when the token is valid", async () => {
      const token = await generateAccessToken({
        data: { userId: "u1", sessionId: "s1" },
      });
      expect(verifyToken({ token })).to.include({
        userId: "u1",
        sessionId: "s1",
      });
    });

    it("should throw when the token was issued for a different audience", async () => {
      const token = await generateAccessToken({
        data: { userId: "u1" },
        audience: JwtTokenAudience.APP_USERS,
      });
      expect(() => verifyToken({ token })).to.throw(
        jwt.JsonWebTokenError,
        "jwt audience invalid. expected: web-users",
      );
    });

    it("should throw when the token was issued by a different issuer", () => {
      const token = jwt.sign({ userId: "u1" }, SECRET, {
        algorithm: "HS256",
        issuer: "someone-else",
        audience: JwtTokenAudience.WEB_USERS,
      });
      expect(() => verifyToken({ token })).to.throw(
        jwt.JsonWebTokenError,
        "jwt issuer invalid. expected: eatMeal",
      );
    });

    it("should throw when the token is unsigned (alg: none)", () => {
      const token = jwt.sign({ userId: "u1" }, "", {
        algorithm: "none",
        issuer: "eatMeal",
        audience: JwtTokenAudience.WEB_USERS,
      });
      expect(() => verifyToken({ token })).to.throw(
        jwt.JsonWebTokenError,
        "jwt signature is required",
      );
    });

    it("should throw when the token was signed with a different secret", async () => {
      const token = await generateAccessToken({
        data: { userId: "u1" },
        secret: "other-secret",
      });
      expect(() => verifyToken({ token })).to.throw(
        jwt.JsonWebTokenError,
        "invalid signature",
      );
    });

    it("should throw TokenExpiredError when the token has expired", async () => {
      const clock = sinon.useFakeTimers(new Date("2026-01-01T00:00:00Z"));
      const token = await generateAccessToken({ data: { userId: "u1" } });
      clock.tick(15 * 60 * 1000 + 1000);
      expect(() => verifyToken({ token })).to.throw(
        TokenExpiredError,
        "jwt expired",
      );
    });
  });

  describe("generateRefreshToken() and hashToken() create and hash refresh tokens", () => {
    it("should return a random 43 character token and its sha256 hash", () => {
      const a = generateRefreshToken();
      const b = generateRefreshToken();

      expect(a.token).to.match(/^[A-Za-z0-9_-]{43}$/);
      expect(a.token).to.not.equal(b.token);
      expect(a.tokenHash).to.equal(
        createHash("sha256").update(a.token).digest("hex"),
      );
      expect(hashToken(a.token)).to.equal(a.tokenHash);
    });
  });

  describe("getUser() loads a user by id", () => {
    it("should return the user when the id exists", async () => {
      const user = makeUser();
      sinon.stub(UserEntity, "findOneBy").resolves(user);
      expect(await getUser("user-1")).to.equal(user);
    });

    it("should throw a 404 RouteError when the user does not exist", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      const err = await getUser("missing").catch((e) => e);
      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(404);
      expect(err.message).to.equal(errors.ACCOUNT_NOT_FOUND);
    });
  });

  describe("generateAccessToken() for a session", () => {
    it("should carry only the data given and use the configured lifetime", async () => {
      stubConfigDefaults();
      const token = await generateAccessToken({
        data: { userId: "user-1", sessionId: "s1" },
      });
      const payload = jwt.decode(token) as jwt.JwtPayload;
      expect(payload).to.include({ userId: "user-1", sessionId: "s1" });
      expect(payload).to.not.have.any.keys("role", "status");
      expect(payload.exp! - payload.iat!).to.equal(15 * 60);
    });
  });

  describe("revokeSessions() revokes sessions and burns refresh tokens", () => {
    function setup(revoked: { id: string; user_id: string }[]) {
      const sessionRepo = fakeRepo(
        fakeQueryBuilder({ execute: { raw: revoked } }),
      );
      const tokenRepo = fakeRepo();
      const deviceRepo = fakeRepo();
      const manager = fakeManager(
        new Map<unknown, any>([
          [SessionEntity, sessionRepo],
          [RefreshTokenEntity, tokenRepo],
          [DeviceTokenEntity, deviceRepo],
        ]),
      );
      return { sessionRepo, tokenRepo, deviceRepo, manager };
    }

    beforeEach(() => stubConfigDefaults());

    it("should do nothing when the userId or session id is empty", async () => {
      const transaction = stubTransaction({});
      await revokeSessions({ userId: "" }, SessionRevokeReason.SIGNOUT);
      expect(transaction.called).to.equal(false);
    });

    it("should run in its own transaction", async () => {
      const { manager, sessionRepo } = setup([]);
      const transaction = stubTransaction(manager);

      await revokeSessions({ userId: "user-1" }, SessionRevokeReason.SIGNOUT);

      expect(transaction.calledOnce).to.equal(true);
      const where = sessionRepo.queryBuilder.where.firstCall.args[0];
      expect(where.userId).to.equal("user-1");
      expect(where.revokedAt.type).to.equal("isNull");
    });

    it("should record the reason and burn unused refresh tokens", async () => {
      const { manager, sessionRepo, tokenRepo } = setup([
        { id: "s1", user_id: "user-1" },
      ]);
      stubTransaction(manager);
      const ids = await revokeSessions(
        { id: "s1" },
        SessionRevokeReason.REUSE_DETECTED,
      );

      expect(ids).to.deep.equal(["s1"]);
      const set = sessionRepo.queryBuilder.set.firstCall.args[0];
      expect(set.revokedAt()).to.equal("now()");
      expect(set.revokeReason).to.equal(SessionRevokeReason.REUSE_DETECTED);

      const [tokenWhere, tokenSet] = tokenRepo.update.firstCall.args;
      expect(tokenWhere.sessionId.value).to.deep.equal(["s1"]);
      expect(tokenSet.usedAt()).to.equal("now()");
    });

    it("should touch nothing else when no session was revoked", async () => {
      const { manager, tokenRepo } = setup([]);
      stubTransaction(manager);
      await revokeSessions({ userId: "user-1" }, SessionRevokeReason.SIGNOUT);
      expect(tokenRepo.update.called).to.equal(false);
    });
  });

  describe("isSessionRevoked() backs the auth middleware", () => {
    it("should report a revoked session as revoked", async () => {
      const find = sinon
        .stub(SessionEntity, "findOne")
        .resolves(makeSession({ revokedAt: new Date() }));
      expect(await isSessionRevoked("session-1")).to.equal(true);
      expect(find.firstCall.args[0]).to.deep.equal({
        select: { id: true, revokedAt: true },
        where: { id: "session-1" },
      });
    });

    it("should report a missing session as revoked", async () => {
      sinon.stub(SessionEntity, "findOne").resolves(null);
      expect(await isSessionRevoked("session-1")).to.equal(true);
    });

    it("should report an active session as not revoked", async () => {
      sinon
        .stub(SessionEntity, "findOne")
        .resolves(makeSession({ revokedAt: null } as any));
      expect(await isSessionRevoked("session-1")).to.equal(false);
    });
  });

  describe("prepareLoginToken() starts a new login session and issues its tokens", () => {
    it("should lock the user row, replace the old session, store the device and return new tokens", async () => {
      stubConfigDefaults();
      stubRedisPipeline();
      const clock = sinon.useFakeTimers(new Date("2026-01-01T00:00:00Z"));
      const userRepo = fakeRepo();
      const sessionRepo = fakeRepo(
        fakeQueryBuilder({
          execute: { raw: [{ id: "old-session", user_id: "user-1" }] },
        }),
      );
      sessionRepo.save.callsFake(async (s) => ({ ...s, id: "new-session" }));
      const tokenRepo = fakeRepo();
      const manager = fakeManager(
        new Map<unknown, any>([
          [UserEntity, userRepo],
          [SessionEntity, sessionRepo],
          [RefreshTokenEntity, tokenRepo],
          [DeviceTokenEntity, fakeRepo()],
        ]),
      );
      stubTransaction(manager);

      const result = await prepareLoginToken(makeUser(), {
        deviceId: "pixel-8",
        platform: ClientPlatform.ANDROID,
        ipAddress: "10.0.0.1",
      });

      expect(userRepo.queryBuilder.setLock.firstCall.args[0]).to.equal(
        "pessimistic_write",
      );
      expect(
        sessionRepo.queryBuilder.set.firstCall.args[0].revokeReason,
      ).to.equal(SessionRevokeReason.REPLACED);

      const expectedExpiry = new Date(clock.now + 30 * DAY_MS);
      expect(sessionRepo.save.firstCall.args[0]).to.deep.include({
        userId: "user-1",
        deviceId: "pixel-8",
        platform: ClientPlatform.ANDROID,
        ipAddress: "10.0.0.1",
        expiresAt: expectedExpiry,
      });
      expect(tokenRepo.save.firstCall.args[0]).to.deep.equal({
        value: hashToken(result.refreshToken),
        sessionId: "new-session",
      });
      expect(result.platform).to.equal(ClientPlatform.ANDROID);
      expect(verifyToken({ token: result.accessToken })).to.include({
        userId: "user-1",
        sessionId: "new-session",
      });
    });
  });
});
