import { expect } from "chai";
import sinon from "sinon";
import jwt, { TokenExpiredError } from "jsonwebtoken";
import { createHash } from "crypto";
import { InternalError, RouteError } from "configs/errors";
import * as redlockConfig from "configs/redlock";
import { errors } from "utils/errors";
import {
  ClientPlatform,
  JwtTokenAudience,
  UserRole,
  UserStatus,
} from "controllers/users/types_users";
import { SessionRevokeReason } from "models/session/session.types";
import { UserEntity } from "models/users/users.entity";
import { SessionEntity } from "models/session/session.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import {
  generateAccessToken,
  getUser,
  hashToken,
  isSessionRevoked,
  prepareLoginToken,
  revokeSessions,
  verifyToken,
} from "./util_auth";
import { generateRefreshToken } from "./refreshToken";
import { fakeQueryBuilder } from "test/helpers/db";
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

    it("should throw a 500 InternalError when the user does not exist", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      const err = await getUser("missing").catch((e) => e);
      expect(err).to.be.instanceOf(InternalError);
      expect(err.statusCode).to.equal(500);
      expect(err.message).to.equal(errors.ACCOUNT_NOT_FOUND.message);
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
    function setup(revoked: { id: string }[]) {
      const queryBuilder = fakeQueryBuilder({ execute: { raw: revoked } });
      const createQueryBuilder = sinon
        .stub(SessionEntity, "createQueryBuilder")
        .returns(queryBuilder as any);
      const updateTokens = sinon.stub(RefreshTokenEntity, "update");
      return { queryBuilder, createQueryBuilder, updateTokens };
    }

    beforeEach(() => stubConfigDefaults());

    it("should throw without writing when the userId or session id is empty", async () => {
      const { createQueryBuilder } = setup([]);
      const err = await revokeSessions(
        { userId: "" },
        SessionRevokeReason.SIGNOUT,
      ).catch((e) => e);

      expect(err).to.be.instanceOf(InternalError);
      expect(createQueryBuilder.called).to.equal(false);
    });

    it("should only revoke sessions that are still active", async () => {
      const { queryBuilder } = setup([]);

      await revokeSessions({ userId: "user-1" }, SessionRevokeReason.SIGNOUT);

      const where = queryBuilder.where.firstCall.args[0];
      expect(where.userId).to.equal("user-1");
      expect(where.revokedAt.type).to.equal("isNull");
    });

    it("should record the reason and burn unused refresh tokens", async () => {
      const { queryBuilder, updateTokens } = setup([{ id: "s1" }]);

      await revokeSessions({ id: "s1" }, SessionRevokeReason.REUSE_DETECTED);

      const set = queryBuilder.set.firstCall.args[0];
      expect(set.revokedAt()).to.equal("now()");
      expect(set.revokeReason).to.equal(SessionRevokeReason.REUSE_DETECTED);

      const [tokenWhere, tokenSet] = updateTokens.firstCall.args as any[];
      expect(tokenWhere.sessionId.value).to.deep.equal(["s1"]);
      expect(tokenSet.usedAt()).to.equal("now()");
    });

    it("should touch nothing else when no session was revoked", async () => {
      const { updateTokens } = setup([]);
      await revokeSessions({ userId: "user-1" }, SessionRevokeReason.SIGNOUT);
      expect(updateTokens.called).to.equal(false);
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
    const device = { deviceId: "pixel-8", platform: ClientPlatform.ANDROID };
    let acquire: sinon.SinonStub;
    let release: sinon.SinonStub;

    beforeEach(() => {
      acquire = sinon
        .stub(redlockConfig, "acquireRedlock")
        .resolves({ acquiredRedlock: "lock" as any, lockExists: false });
      release = sinon.stub(redlockConfig, "releaseRedlock").resolves(true);
    });

    it("should hold the login lock, replace the old session, store the device and return new tokens", async () => {
      stubConfigDefaults();
      stubRedisPipeline();
      const clock = sinon.useFakeTimers(new Date("2026-01-01T00:00:00Z"));
      const queryBuilder = fakeQueryBuilder({
        execute: { raw: [{ id: "old-session" }] },
      });
      sinon
        .stub(SessionEntity, "createQueryBuilder")
        .returns(queryBuilder as any);
      sinon.stub(RefreshTokenEntity, "update");
      const saveSession = sinon
        .stub(SessionEntity, "save")
        .callsFake(async (s: any) => ({ ...s, id: "new-session" }));
      const saveToken = sinon.stub(RefreshTokenEntity, "save");

      const result = await prepareLoginToken(makeUser(), {
        deviceId: "pixel-8",
        platform: ClientPlatform.ANDROID,
        ipAddress: "10.0.0.1",
      });

      expect(acquire.firstCall.args[0]).to.equal("auth:login:user-1");
      expect(release.calledOnceWithExactly("lock" as any)).to.equal(true);
      expect(queryBuilder.set.firstCall.args[0].revokeReason).to.equal(
        SessionRevokeReason.REPLACED,
      );

      const expectedExpiry = new Date(clock.now + 30 * DAY_MS);
      expect(saveSession.firstCall.args[0]).to.deep.include({
        userId: "user-1",
        deviceId: "pixel-8",
        platform: ClientPlatform.ANDROID,
        ipAddress: "10.0.0.1",
        expiresAt: expectedExpiry,
      });
      expect(saveToken.firstCall.args[0]).to.deep.equal({
        value: hashToken(result.refreshToken),
        sessionId: "new-session",
      });
      expect(result.platform).to.equal(ClientPlatform.ANDROID);
      expect(verifyToken({ token: result.accessToken })).to.include({
        userId: "user-1",
        sessionId: "new-session",
      });
    });

    it("should return 409 AUTH_LOGIN_IN_PROGRESS while another login holds the lock", async () => {
      acquire.resolves({ acquiredRedlock: undefined as any, lockExists: true });
      const saveSession = sinon.stub(SessionEntity, "save");

      const err = await prepareLoginToken(makeUser(), device).catch((e) => e);

      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(409);
      expect(err.message).to.equal(errors.AUTH_LOGIN_IN_PROGRESS.message);
      expect(saveSession.called).to.equal(false);
    });

    it("should release the lock when the login fails", async () => {
      stubConfigDefaults();
      sinon
        .stub(SessionEntity, "createQueryBuilder")
        .throws(new Error("db down"));

      const err = await prepareLoginToken(makeUser(), device).catch((e) => e);

      expect(err.message).to.equal("db down");
      expect(release.calledOnceWithExactly("lock" as any)).to.equal(true);
    });
  });
});
