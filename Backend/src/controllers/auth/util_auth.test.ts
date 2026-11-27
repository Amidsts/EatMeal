import { expect } from "chai";
import sinon from "sinon";
import jwt, { TokenExpiredError } from "jsonwebtoken";
import { createHash } from "crypto";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import { JwtTokenAudience } from "controllers/users/types_users";
import { UserEntity } from "models/users/users.entity";
import { SessionEntity } from "models/session/session.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import {
  generateAccessToken,
  generateRefreshToken,
  getUser,
  hashToken,
  prepareLoginToken,
  revokeActiveSessions,
  revokeSessionForRefreshToken,
  verifyToken,
} from "./util_auth";
import {
  fakeManager,
  fakeQueryBuilder,
  fakeRepo,
  stubTransaction,
} from "test/helpers/db";
import { makeRefreshToken, makeUser } from "test/helpers/fixtures";

const SECRET = process.env.JWT_ACCESS_TOKEN_SECRET!;
const DAY_MS = 24 * 60 * 60 * 1000;

describe("Auth helpers for tokens, sessions and user lookup", () => {
  describe("generateAccessToken() signs a JWT access token", () => {
    it("should sign with HS256, issuer eatMeal, the web-users audience and a 15 minute expiry, without the role", () => {
      const token = generateAccessToken({
        data: { userId: "u1", sessionId: "s1" },
      });
      const decoded = jwt.decode(token, { complete: true }) as jwt.Jwt;
      const payload = decoded.payload as jwt.JwtPayload;

      expect(decoded.header.alg).to.equal("HS256");
      expect(payload.iss).to.equal("eatMeal");
      expect(payload.aud).to.equal(JwtTokenAudience.WEB_USERS);
      expect(payload.exp! - payload.iat!).to.equal(15 * 60);
      expect(payload).to.include({ userId: "u1", sessionId: "s1" });
      expect(payload).to.not.have.property("role");
    });
  });

  describe("verifyToken() verifies a JWT access token", () => {
    it("should return the payload when the token is valid", () => {
      const token = generateAccessToken({
        data: { userId: "u1", sessionId: "s1" },
      });
      expect(verifyToken({ token })).to.include({
        userId: "u1",
        sessionId: "s1",
      });
    });

    it("should throw when the token was issued for a different audience", () => {
      const token = generateAccessToken({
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

    it("should throw when the token was signed with a different secret", () => {
      const token = generateAccessToken({
        data: { userId: "u1" },
        secret: "other-secret",
      });
      expect(() => verifyToken({ token })).to.throw(
        jwt.JsonWebTokenError,
        "invalid signature",
      );
    });

    it("should throw TokenExpiredError when the token has expired", () => {
      const clock = sinon.useFakeTimers(new Date("2026-01-01T00:00:00Z"));
      const token = generateAccessToken({ data: { userId: "u1" } });
      clock.tick(15 * 60 * 1000 + 1000);
      expect(() => verifyToken({ token })).to.throw(TokenExpiredError, "jwt expired");
    });

    it("should ignore an audience passed in options and still require the web-users audience", () => {
      const token = generateAccessToken({
        data: { userId: "u1" },
        audience: JwtTokenAudience.APP_USERS,
      });
      expect(() =>
        verifyToken({ token, options: { audience: JwtTokenAudience.APP_USERS } }),
      ).to.throw(
        jwt.JsonWebTokenError,
        "jwt audience invalid. expected: web-users",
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

  describe("revokeActiveSessions() revokes active sessions and burns their unused refresh tokens", () => {
    function setup(revokedIds: string[]) {
      const sessionRepo = fakeRepo(
        fakeQueryBuilder({ execute: { raw: revokedIds.map((id) => ({ id })) } }),
      );
      const tokenRepo = fakeRepo();
      const manager = fakeManager(
        new Map<unknown, any>([
          [SessionEntity, sessionRepo],
          [RefreshTokenEntity, tokenRepo],
        ]),
      );
      return { sessionRepo, tokenRepo, manager };
    }

    it("should do nothing when the userId or session id is empty", async () => {
      const transaction = stubTransaction({});
      await revokeActiveSessions({ userId: "" });
      await revokeActiveSessions({ id: undefined as unknown as string });
      expect(transaction.called).to.equal(false);
    });

    it("should open its own transaction when no entity manager is passed in", async () => {
      const { manager, sessionRepo } = setup([]);
      const transaction = stubTransaction(manager);

      await revokeActiveSessions({ userId: "user-1" });

      expect(transaction.calledOnce).to.equal(true);
      expect(sessionRepo.queryBuilder.where.firstCall.args[0]).to.deep.equal({
        userId: "user-1",
        revoked: false,
      });
    });

    it("should revoke the matching active sessions and mark their unused refresh tokens as used", async () => {
      const { manager, sessionRepo, tokenRepo } = setup(["s1", "s2"]);

      await revokeActiveSessions({ id: "s1" }, manager as any);

      expect(sessionRepo.queryBuilder.set.firstCall.args[0]).to.deep.equal({
        revoked: true,
      });
      expect(sessionRepo.queryBuilder.where.firstCall.args[0]).to.deep.equal({
        id: "s1",
        revoked: false,
      });
      const [where, set] = tokenRepo.update.firstCall.args;
      expect(where.sessionId.value).to.deep.equal(["s1", "s2"]);
      expect(where.usedAt.type).to.equal("isNull");
      expect(set.usedAt()).to.equal("now()");
    });

    it("should not update any refresh tokens when no session was revoked", async () => {
      const { manager, tokenRepo } = setup([]);
      await revokeActiveSessions({ userId: "user-1" }, manager as any);
      expect(tokenRepo.update.called).to.equal(false);
    });
  });

  describe("revokeSessionForRefreshToken() revokes the session a refresh token belongs to", () => {
    it("should do nothing when the token is empty", async () => {
      const find = sinon.stub(RefreshTokenEntity, "findOneBy");
      const result = await revokeSessionForRefreshToken("");
      expect(result).to.equal(undefined);
      expect(find.called).to.equal(false);
    });

    it("should do nothing when the token does not exist", async () => {
      sinon.stub(RefreshTokenEntity, "findOneBy").resolves(null);
      const transaction = stubTransaction({});
      await revokeSessionForRefreshToken("raw");
      expect(transaction.called).to.equal(false);
    });

    it("should find the token by its hash and revoke its session", async () => {
      const find = sinon
        .stub(RefreshTokenEntity, "findOneBy")
        .resolves(makeRefreshToken({ sessionId: "s9" }));
      const sessionRepo = fakeRepo();
      const manager = fakeManager(
        new Map<unknown, any>([
          [SessionEntity, sessionRepo],
          [RefreshTokenEntity, fakeRepo()],
        ]),
      );
      stubTransaction(manager);

      await revokeSessionForRefreshToken("raw");

      expect(find.firstCall.args[0]).to.deep.equal({ value: hashToken("raw") });
      expect(sessionRepo.queryBuilder.where.firstCall.args[0]).to.deep.equal({
        id: "s9",
        revoked: false,
      });
    });
  });

  describe("prepareLoginToken() starts a new login session and issues its tokens", () => {
    it("should lock the user row, revoke the old session, create a 30 day session and return new tokens", async () => {
      const clock = sinon.useFakeTimers(new Date("2026-01-01T00:00:00Z"));
      const userRepo = fakeRepo();
      const sessionRepo = fakeRepo(
        fakeQueryBuilder({ execute: { raw: [{ id: "old-session" }] } }),
      );
      sessionRepo.save.callsFake(async (s) => ({ ...s, id: "new-session" }));
      const tokenRepo = fakeRepo();
      const manager = fakeManager(
        new Map<unknown, any>([
          [UserEntity, userRepo],
          [SessionEntity, sessionRepo],
          [RefreshTokenEntity, tokenRepo],
        ]),
      );
      stubTransaction(manager);

      const result = await prepareLoginToken(makeUser());

      expect(userRepo.queryBuilder.setLock.firstCall.args[0]).to.equal(
        "pessimistic_write",
      );
      expect(userRepo.queryBuilder.setLock.calledBefore(sessionRepo.queryBuilder.update))
        .to.equal(true);
      expect(tokenRepo.update.firstCall.args[0].sessionId.value).to.deep.equal([
        "old-session",
      ]);

      const expectedExpiry = new Date(clock.now + 30 * DAY_MS);
      expect(sessionRepo.save.firstCall.args[0]).to.deep.equal({
        userId: "user-1",
        expiresAt: expectedExpiry,
      });
      expect(tokenRepo.save.firstCall.args[0]).to.deep.equal({
        value: hashToken(result.refreshToken),
        sessionId: "new-session",
      });
      expect(result.refreshTokenExpiresAt).to.deep.equal(expectedExpiry);
      expect(result.refreshToken).to.match(/^[A-Za-z0-9_-]{43}$/);
      expect(verifyToken({ token: result.accessToken })).to.include({
        userId: "user-1",
        sessionId: "new-session",
      });
    });
  });
});
