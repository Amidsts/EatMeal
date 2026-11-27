import { expect } from "chai";
import sinon from "sinon";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import * as otpModule from "controllers/otp";
import { UserEntity } from "models/users/users.entity";
import { SessionEntity } from "models/session/session.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import * as utilAuth from "./util_auth";
import { emailLogin, emailSignUp, logout, refreshToken } from "./index";
import {
  fakeManager,
  fakeRepo,
  stubTransaction,
} from "test/helpers/db";
import {
  makeRefreshToken,
  makeSession,
  makeUser,
} from "test/helpers/fixtures";

const signup = {
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  phone: "+2348000000000",
};

async function rejection(promise: Promise<unknown>): Promise<RouteError> {
  const err = await promise.then(
    () => {
      throw new Error("expected rejection");
    },
    (e) => e,
  );
  expect(err).to.be.instanceOf(RouteError);
  return err;
}

describe("Auth controller for email sign-up, login, logout and token refresh", () => {
  let createOtp: sinon.SinonStub;

  beforeEach(() => {
    createOtp = sinon.stub(otpModule, "createOtp").resolves();
  });

  describe("emailSignUp() registers a new user and sends them an OTP", () => {
    it("should create the user and send an OTP to their email when the email is new", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      const create = sinon.stub(UserEntity, "createUser").resolves(makeUser());

      const result = await emailSignUp(signup);

      expect(result).to.equal(undefined);
      expect(create.firstCall.args[0]).to.deep.equal(signup);
      expect(createOtp.calledOnceWith(signup.email)).to.equal(true);
    });

    it("should throw 401 INVALID_CREDENTIAL and send no OTP when the email is already registered", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
      const create = sinon.stub(UserEntity, "createUser");

      const err = await rejection(emailSignUp(signup));

      expect(err.statusCode).to.equal(401);
      expect(err.message).to.equal(errors.INVALID_CREDENTIAL);
      expect(create.called).to.equal(false);
      expect(createOtp.called).to.equal(false);
    });

    it("should throw the same 401 error when a concurrent sign-up inserts the email first (unique violation 23505)", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      sinon
        .stub(UserEntity, "createUser")
        .rejects(Object.assign(new Error("dup"), { code: "23505" }));

      const err = await rejection(emailSignUp(signup));

      expect(err.statusCode).to.equal(401);
      expect(err.message).to.equal(errors.INVALID_CREDENTIAL);
      expect(createOtp.called).to.equal(false);
    });

    it("should rethrow the original error when inserting the user fails for any other reason", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      const failure = new Error("db down");
      sinon.stub(UserEntity, "createUser").rejects(failure);

      const err = await emailSignUp(signup).catch((e) => e);

      expect(err).to.equal(failure);
      expect(createOtp.called).to.equal(false);
    });
  });

  describe("emailLogin() sends a login OTP to an existing user", () => {
    it("should send an OTP when the email belongs to an existing user", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
      const result = await emailLogin("ada@example.com");
      expect(result).to.equal("We've sent an OTP to this email");
      expect(createOtp.calledOnceWith("ada@example.com")).to.equal(true);
    });

    it("should throw 401 and send no OTP when the email is not registered", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      const err = await rejection(emailLogin("nobody@example.com"));
      expect(err.statusCode).to.equal(401);
      expect(err.message).to.equal(errors.INVALID_CREDENTIAL);
      expect(createOtp.called).to.equal(false);
    });
  });

  describe("logout() ends the session tied to a refresh token", () => {
    it("should revoke the session that the given refresh token belongs to", async () => {
      const revoke = sinon
        .stub(utilAuth, "revokeSessionForRefreshToken")
        .resolves();
      const result = await logout("raw-token");
      expect(result).to.equal(undefined);
      expect(revoke.calledOnceWith("raw-token")).to.equal(true);
    });
  });

  describe("refreshToken() rotates the refresh token and issues a new access token", () => {
    let tokenRepo: ReturnType<typeof fakeRepo>;
    let sessionRepo: ReturnType<typeof fakeRepo>;
    let findToken: sinon.SinonStub;

    beforeEach(() => {
      tokenRepo = fakeRepo();
      sessionRepo = fakeRepo();
      stubTransaction(
        fakeManager(
          new Map<unknown, any>([
            [RefreshTokenEntity, tokenRepo],
            [SessionEntity, sessionRepo],
          ]),
        ),
      );
      findToken = sinon.stub(RefreshTokenEntity, "findOne");
    });

    function givenToken(
      token: Partial<RefreshTokenEntity> = {},
      session: Partial<SessionEntity> = {},
    ) {
      findToken.resolves(
        makeRefreshToken({ ...token, session: makeSession(session) }),
      );
    }

    async function expectSessionExpired(promise: Promise<unknown>) {
      const err = await rejection(promise);
      expect(err.statusCode).to.equal(401);
      expect(err.message).to.equal(errors.SESSION_EXPIRED);
    }

    function sessionWasRevoked(id = "session-1") {
      return sessionRepo.queryBuilder.where.calledWith({ id, revoked: false });
    }

    it("should look up the refresh token by its sha256 hash, not the raw value", async () => {
      findToken.resolves(null);
      await expectSessionExpired(refreshToken("raw"));
      expect(findToken.firstCall.args[0]).to.deep.equal({
        where: { value: utilAuth.hashToken("raw") },
        relations: { session: true },
      });
    });

    it("should throw 401 when the refresh token does not exist", async () => {
      findToken.resolves(null);
      await expectSessionExpired(refreshToken("raw"));
      expect(tokenRepo.update.called).to.equal(false);
    });

    it("should throw 401 and issue no new token when the session is already revoked", async () => {
      givenToken({}, { revoked: true });
      await expectSessionExpired(refreshToken("raw"));
      expect(tokenRepo.insert.called).to.equal(false);
    });

    it("should revoke the session and throw 401 when an already used refresh token is reused", async () => {
      givenToken({ usedAt: new Date() });
      await expectSessionExpired(refreshToken("raw"));
      expect(sessionWasRevoked()).to.equal(true);
      expect(tokenRepo.insert.called).to.equal(false);
    });

    it("should revoke the session and issue no new token when the session has expired", async () => {
      givenToken({}, { expiresAt: new Date(Date.now() - 1000) });
      await expectSessionExpired(refreshToken("raw"));
      expect(sessionWasRevoked()).to.equal(true);
      expect(tokenRepo.insert.called).to.equal(false);
    });

    it("should revoke the session when a concurrent refresh used the token first", async () => {
      givenToken();
      tokenRepo.update.resolves({ affected: 0 });

      await expectSessionExpired(refreshToken("raw"));

      expect(tokenRepo.insert.called).to.equal(false);
      expect(sessionWasRevoked()).to.equal(true);
    });

    it("should revoke the session when the token's user no longer exists", async () => {
      givenToken();
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      await expectSessionExpired(refreshToken("raw"));
      expect(sessionWasRevoked()).to.equal(true);
    });

    it("should mark the old token used, save a new refresh token and return a new access token when the token is valid", async () => {
      const expiresAt = new Date(Date.now() + 1000 * 60 * 60);
      givenToken({}, { expiresAt });
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());

      const result = await refreshToken("raw");

      const [where, set] = tokenRepo.update.firstCall.args;
      expect(where.id).to.equal("rt-1");
      expect(where.usedAt.type).to.equal("isNull");
      expect(set.usedAt()).to.equal("now()");
      expect(tokenRepo.insert.firstCall.args[0]).to.deep.equal({
        value: utilAuth.hashToken(result.newRefreshToken),
        sessionId: "session-1",
      });
      expect(Object.keys(result)).to.have.members([
        "accessToken",
        "newRefreshToken",
        "refreshTokenExpiresAt",
      ]);
      expect(result.newRefreshToken).to.match(/^[A-Za-z0-9_-]{43}$/);
      expect(result.newRefreshToken).to.not.equal("raw");
      expect(result.refreshTokenExpiresAt).to.equal(expiresAt);
      expect(utilAuth.verifyToken({ token: result.accessToken })).to.include({
        userId: "user-1",
        sessionId: "session-1",
      });
      expect(sessionWasRevoked()).to.equal(false);
    });
  });
});
