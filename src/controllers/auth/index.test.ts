import { expect } from "chai";
import sinon from "sinon";
import { RouteError } from "configs/errors";
import { ClientPlatform, UserRole, UserStatus } from "controllers/users/types_users";
import * as otp from "controllers/otp";
import { OtpPurpose } from "controllers/otp";
import * as utilAuth from "./util_auth";
import * as redlockConfig from "configs/redlock";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { RiderProfileEntity } from "models/riderProfile/rider_profile.entity";
import { UserEntity } from "models/users/users.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { SessionEntity } from "models/session/session.entity";
import { SessionRevokeReason } from "models/session/session.types";
import { resendOtp, selectRole, signIn, signUp, verifyAuthOtp } from "./index";
import { refreshToken } from "./refreshToken";
import { makeRefreshToken, makeSession, makeUser } from "test/helpers/fixtures";
import { stubConfigDefaults } from "test/helpers/stubs";

const EMAIL = "ada@example.com";
const PHONE = "+2348031234567";
const DEVICE = { deviceId: "pixel-8", platform: ClientPlatform.ANDROID };
const TOKENS = {
  accessToken: "access",
  refreshToken: "refresh",
  refreshTokenExpiresAt: new Date("2026-02-01T00:00:00Z"),
  platform: ClientPlatform.ANDROID,
};

const OTP_DETAILS = {
  codeLength: 6,
  codeType: otp.OtpCodeType.NUMERIC,
  expiresInSeconds: 60,
};

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe("Auth controller for passwordless sign-up, sign-in and token refresh", () => {
  let issue: sinon.SinonStub;
  let consume: sinon.SinonStub;

  beforeEach(() => {
    stubConfigDefaults();
    issue = sinon.stub(otp, "sendOtp").resolves(OTP_DETAILS);
    consume = sinon.stub(otp, "verifyOtp").resolves();
  });

  describe("signUp() (02 §6.1)", () => {
    const input = {
      firstName: "Ada",
      lastName: "L",
      email: EMAIL,
      phoneNumber: PHONE,
    };

    it("should create an EMAIL_UNVERIFIED user and send an AUTH code for a new email", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      const create = sinon.stub(UserEntity, "createUser").resolves(makeUser());

      const result = await signUp(input);

      expect(result).to.deep.equal(OTP_DETAILS);
      expect(create.firstCall.args[0]).to.deep.equal(input);
      expect(issue.firstCall.args[0]).to.deep.equal({
        purpose: OtpPurpose.AUTH,
        sendTo: EMAIL,
      });
    });

    for (const status of [UserStatus.EMAIL_UNVERIFIED, UserStatus.ACTIVE]) {
      it(`should throw 409 ACCOUNT_EXISTS and never update when the email belongs to a ${status} user`, async () => {
        sinon.stub(UserEntity, "findOneBy").resolves(makeUser({ status }));
        const update = sinon.stub(UserEntity, "update");
        const create = sinon.stub(UserEntity, "createUser");

        const err = await signUp(input).catch((e) => e);

        expect(err).to.be.instanceOf(RouteError);
        expect(err.statusCode).to.equal(409);
        expect(err.code).to.equal("account_exists");
        expect(update.called).to.equal(false);
        expect(create.called).to.equal(false);
        expect(issue.called).to.equal(false);
      });
    }

    it("should not check the phone number", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      const findOne = sinon.stub(UserEntity, "findOne");
      sinon.stub(UserEntity, "createUser").resolves(makeUser());

      await signUp(input);

      expect(findOne.called).to.equal(false);
    });

    it("should throw ACCOUNT_EXISTS when a concurrent sign-up inserted the email first", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      sinon
        .stub(UserEntity, "createUser")
        .rejects({ code: "23505", constraint: "UQ_users_email" });

      const err = await signUp(input).catch((e) => e);

      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(409);
      expect(err.code).to.equal("account_exists");
      expect(issue.called).to.equal(false);
    });
    it("should throw AUTH_PHONE_TAKEN when the phone number belongs to another account", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      sinon
        .stub(UserEntity, "createUser")
        .rejects({ code: "23505", constraint: "UQ_users_phone_number" });

      const err = await signUp(input).catch((e) => e);

      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(409);
      expect(err.code).to.equal("auth_phone_taken");
      expect(issue.called).to.equal(false);
    });
  });

  describe("verifyAuthOtp() for an EMAIL_UNVERIFIED account", () => {
    it("should consume the AUTH code, move the user to ROLE_PENDING and start a session", async () => {
      const find = sinon.stub(UserEntity, "findOneBy");
      find.resolves(makeUser({ status: UserStatus.EMAIL_UNVERIFIED }));
      sinon
        .stub(UserEntity, "findOneByOrFail")
        .resolves(makeUser({ status: UserStatus.ROLE_PENDING }));
      const update = sinon.stub(UserEntity, "update").resolves({} as any);
      const login = sinon.stub(utilAuth, "prepareLoginToken").resolves(TOKENS);

      const result = await verifyAuthOtp({
        email: EMAIL,
        code: "123456",
        device: DEVICE,
      });

      expect(consume.firstCall.args[0]).to.deep.equal({
        purpose: OtpPurpose.AUTH,
        sendTo: EMAIL,
        code: "123456",
      });
      const [where, set] = update.firstCall.args as [
        unknown,
        Record<string, any>,
      ];
      expect(where).to.deep.equal({
        id: "user-1",
        status: UserStatus.EMAIL_UNVERIFIED,
      });
      expect(set.status).to.equal(UserStatus.ROLE_PENDING);
      expect(set.emailVerifiedAt).to.be.instanceOf(Date);
      expect(login.firstCall.args[1]).to.equal(DEVICE);
      expect(result.accessToken).to.equal("access");
    });

    it("should answer OTP_INVALID without consuming for an unknown email", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      const err = await verifyAuthOtp({
        email: EMAIL,
        code: "123456",
        device: DEVICE,
      }).catch((e) => e);
      expect(err.code).to.equal("otp_invalid");
      expect(consume.called).to.equal(false);
    });
  });

  describe("signIn() (02 §6.2)", () => {
    it("should throw 404 ACCOUNT_NOT_FOUND and send nothing for an unknown email", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      const err = await signIn(EMAIL).catch((e) => e);
      await flush();
      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(404);
      expect(issue.called).to.equal(false);
    });

    it("should throw 403 AUTH_ACCOUNT_DEACTIVATED and send nothing for a DEACTIVATED account", async () => {
      sinon
        .stub(UserEntity, "findOneBy")
        .resolves(makeUser({ status: UserStatus.DEACTIVATED }));
      const err = await signIn(EMAIL).catch((e) => e);
      await flush();
      expect(err.statusCode).to.equal(403);
      expect(err.code).to.equal("auth_account_deactivated");
      expect(issue.called).to.equal(false);
    });

    it("should send an AUTH code for an active account", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
      await signIn(EMAIL);
      await flush();
      expect(issue.firstCall.args[0].purpose).to.equal(OtpPurpose.AUTH);
    });

    for (const [name, request] of Object.entries({ signIn, resendOtp })) {
      it(`should return the OTP details from ${name}()`, async () => {
        sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
        expect(await request(EMAIL)).to.deep.equal(OTP_DETAILS);
      });
    }

    it("should send an AUTH code to an unverified account so it can finish sign-up", async () => {
      sinon
        .stub(UserEntity, "findOneBy")
        .resolves(makeUser({ status: UserStatus.EMAIL_UNVERIFIED }));
      await signIn(EMAIL);
      await flush();
      expect(issue.firstCall.args[0].purpose).to.equal(OtpPurpose.AUTH);
    });

    it("should surface an error when the code cannot be issued", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
      issue.rejects(new Error("redis down"));
      const err = await signIn(EMAIL).catch((e) => e);
      expect(err.message).to.equal("redis down");
    });
  });

  describe("verifyAuthOtp() for a verified account", () => {
    it("should consume the code and start a session without updating the user", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
      sinon.stub(UserEntity, "findOneByOrFail").resolves(makeUser());
      const update = sinon.stub(UserEntity, "update").resolves({} as any);
      sinon.stub(utilAuth, "prepareLoginToken").resolves(TOKENS);

      const result = await verifyAuthOtp({
        email: EMAIL,
        code: "123456",
        device: DEVICE,
      });

      expect(consume.firstCall.args[0].purpose).to.equal(OtpPurpose.AUTH);
      expect(update.called).to.equal(false);
    });

    it("should refuse a DEACTIVATED account with 403", async () => {
      sinon
        .stub(UserEntity, "findOneBy")
        .resolves(makeUser({ status: UserStatus.DEACTIVATED }));
      const err = await verifyAuthOtp({
        email: EMAIL,
        code: "123456",
        device: DEVICE,
      }).catch((e) => e);
      expect(err.statusCode).to.equal(403);
      expect(err.code).to.equal("auth_account_deactivated");
    });
  });

  describe("refreshToken() rotates refresh tokens (02 §6.3)", () => {
    let revoke: sinon.SinonStub;

    beforeEach(() => {
      revoke = sinon.stub(utilAuth, "revokeSessions").resolves();
    });

    it("should revoke the session with REUSE_DETECTED and throw SESSION_EXPIRED for a used token", async () => {
      sinon.stub(RefreshTokenEntity, "findOne").resolves(
        makeRefreshToken({
          usedAt: new Date(),
          session: makeSession(),
        } as any),
      );

      const err = await refreshToken("raw").catch((e) => e);

      expect(err.statusCode).to.equal(401);
      expect(err.code).to.equal("session_expired");
      expect(revoke.firstCall.args).to.deep.equal([
        { id: "session-1" },
        SessionRevokeReason.REUSE_DETECTED,
      ]);
    });

    it("should throw SESSION_EXPIRED without revoking anything for an unknown token", async () => {
      sinon.stub(RefreshTokenEntity, "findOne").resolves(null);

      const err = await refreshToken("raw").catch((e) => e);

      expect(err.statusCode).to.equal(401);
      expect(err.code).to.equal("session_expired");
      expect(revoke.called).to.equal(false);
    });

    it("should throw SESSION_EXPIRED for a revoked session", async () => {
      sinon.stub(RefreshTokenEntity, "findOne").resolves(
        makeRefreshToken({
          session: makeSession({ revokedAt: new Date() }),
        } as any),
      );
      const err = await refreshToken("raw").catch((e) => e);
      expect(err.code).to.equal("session_expired");
      expect(revoke.called).to.equal(false);
    });

    it("should revoke with EXPIRED when the session has expired", async () => {
      sinon.stub(RefreshTokenEntity, "findOne").resolves(
        makeRefreshToken({
          session: makeSession({ expiresAt: new Date(Date.now() - 1000) }),
        } as any),
      );
      const err = await refreshToken("raw").catch((e) => e);
      expect(err.code).to.equal("session_expired");
      expect(revoke.firstCall.args[1]).to.equal(SessionRevokeReason.EXPIRED);
    });

    it("should claim the old token, store the new one and keep the session expiry", async () => {
      sinon.useFakeTimers(new Date("2026-01-01T00:00:00Z"));
      const session = makeSession({ expiresAt: new Date("2026-01-20T00:00:00Z") });
      sinon
        .stub(RefreshTokenEntity, "findOne")
        .resolves(makeRefreshToken({ session } as any));
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
      sinon.stub(utilAuth, "generateAccessToken").resolves("new-access");
      const claimToken = sinon
        .stub(RefreshTokenEntity, "update")
        .resolves({ affected: 1, raw: [], generatedMaps: [] });
      const insertToken = sinon.stub(RefreshTokenEntity, "insert");
      const updateSession: sinon.SinonStub = sinon.stub(SessionEntity, "update");

      const result = await refreshToken("raw");

      const [claimWhere] = claimToken.firstCall.args as any[];
      expect(claimWhere.id).to.equal("rt-1");
      expect(claimWhere.usedAt.type).to.equal("isNull");
      expect(insertToken.firstCall.args[0]).to.deep.equal({
        value: utilAuth.hashToken(result.refreshToken),
        sessionId: "session-1",
      });
      expect(updateSession.firstCall.args[1]).to.not.have.property("expiresAt");
      expect(result.refreshTokenExpiresAt).to.deep.equal(session.expiresAt);
      expect(result.accessToken).to.equal("new-access");
      expect(result.platform).to.equal(ClientPlatform.ANDROID);
    });

    it("should treat losing the concurrent claim as reuse", async () => {
      sinon
        .stub(RefreshTokenEntity, "findOne")
        .resolves(makeRefreshToken({ session: makeSession() } as any));
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
      sinon
        .stub(RefreshTokenEntity, "update")
        .resolves({ affected: 0, raw: [], generatedMaps: [] });
      const insertToken = sinon.stub(RefreshTokenEntity, "insert");

      const err = await refreshToken("raw").catch((e) => e);
      expect(err.code).to.equal("session_expired");
      expect(revoke.firstCall.args[1]).to.equal(
        SessionRevokeReason.REUSE_DETECTED,
      );
      expect(insertToken.called).to.equal(false);
    });
  });

  describe("selectRole() makes the one-time role choice (02 §6.4)", () => {
    let updateUser: sinon.SinonStub;
    let insertCook: sinon.SinonStub;
    let insertRider: sinon.SinonStub;
    let createBalance: sinon.SinonStub;
    let acquire: sinon.SinonStub;
    let getUser: sinon.SinonStub;
    let release: sinon.SinonStub;

    // before: the user as first read; after: the user re-read once the update ran
    function givenUser(before: UserEntity, after?: UserEntity) {
      getUser.onFirstCall().resolves(before);
      if (after) getUser.onSecondCall().resolves(after);
    }

    beforeEach(() => {
      updateUser = sinon
        .stub(UserEntity, "update")
        .resolves({ affected: 1, raw: [], generatedMaps: [] });
      insertCook = sinon
        .stub(CookProfileEntity, "createOrIgnore")
        .resolves({} as CookProfileEntity);
      insertRider = sinon
        .stub(RiderProfileEntity, "createOrIgnore")
        .resolves({} as RiderProfileEntity);
      createBalance = sinon
        .stub(AccountBalanceEntity, "createUserAccountBalance")
        .resolves({} as AccountBalanceEntity);
      getUser = sinon.stub(utilAuth, "getUser").resolves(makeUser());
      acquire = sinon
        .stub(redlockConfig, "acquireRedlock")
        .resolves({ acquiredRedlock: "lock" as any, lockExists: false });
      release = sinon.stub(redlockConfig, "releaseRedlock").resolves(true);
    });

    const rolePending = () =>
      makeUser({ role: null, status: UserStatus.ROLE_PENDING });

    it("should make a CUSTOMER ACTIVE and provision an NGN balance without a profile", async () => {
      givenUser(rolePending());

      await selectRole({ userId: "user-1", role: UserRole.CUSTOMER });

      expect(acquire.firstCall.args[0]).to.equal("onboarding:select_role:user-1");
      const [where, set] = updateUser.firstCall.args;
      expect(where.id).to.equal("user-1");
      expect(where.status).to.equal(UserStatus.ROLE_PENDING);
      expect(where.role.type).to.equal("isNull");
      expect(set).to.include({ role: UserRole.CUSTOMER, status: UserStatus.ACTIVE });
      expect(set.activatedAt).to.be.instanceOf(Date);
      expect(insertCook.called).to.equal(false);
      expect(insertRider.called).to.equal(false);
      expect(createBalance.firstCall.args).to.deep.equal([
        { userId: "user-1", currency: "NGN" },
      ]);
      expect(release.calledOnceWithExactly("lock" as any)).to.equal(true);
    });

    it("should leave a COOK in PENDING_VERIFICATION with an empty cook profile and a balance", async () => {
      givenUser(
        rolePending(),
        makeUser({ role: UserRole.COOK, status: UserStatus.PENDING_VERIFICATION }),
      );

      await selectRole({ userId: "user-1", role: UserRole.COOK });

      const set = updateUser.firstCall.args[1];
      expect(set).to.include({ role: UserRole.COOK, status: UserStatus.PENDING_VERIFICATION });
      expect(set).to.not.have.property("activatedAt");
      expect(insertCook.firstCall.args[0]).to.deep.equal({ userId: "user-1" });
      expect(createBalance.calledOnce).to.equal(true);
    });

    it("should create an empty rider profile for a RIDER", async () => {
      givenUser(
        rolePending(),
        makeUser({ role: UserRole.RIDER, status: UserStatus.PENDING_VERIFICATION }),
      );
      await selectRole({ userId: "user-1", role: UserRole.RIDER });
      expect(insertRider.firstCall.args[0]).to.deep.equal({ userId: "user-1" });
    });

    for (const role of [UserRole.ADMIN, UserRole.SYSTEM]) {
      it(`should reject ${role} with ONBOARDING_ROLE_NOT_ALLOWED before writing anything`, async () => {
        const err = await selectRole({ userId: "user-1", role }).catch((e) => e);

        expect(err).to.be.instanceOf(RouteError);
        expect(err.code).to.equal("onboarding_role_not_allowed");
        expect(updateUser.called).to.equal(false);
        expect(createBalance.called).to.equal(false);
      });
    }

    it("should return 409 ONBOARDING_ROLE_ALREADY_SET on a second attempt without writing anything", async () => {
      givenUser(
        makeUser({ role: UserRole.CUSTOMER, status: UserStatus.ACTIVE }),
      );

      const err = await selectRole({ userId: "user-1", role: UserRole.COOK }).catch((e) => e);

      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(409);
      expect(err.code).to.equal("onboarding_role_already_set");
      expect(updateUser.called).to.equal(false);
      expect(createBalance.called).to.equal(false);
      expect(release.calledOnce).to.equal(true);
    });

    it("should return 409 ONBOARDING_ROLE_SELECTION_IN_PROGRESS while another selection holds the lock", async () => {
      acquire.resolves({ acquiredRedlock: undefined as any, lockExists: true });

      const err = await selectRole({ userId: "user-1", role: UserRole.COOK }).catch((e) => e);

      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(409);
      expect(updateUser.called).to.equal(false);
    });

    it("should finish provisioning without updating the user when retried with the same role", async () => {
      const cook = makeUser({
        role: UserRole.COOK,
        status: UserStatus.PENDING_VERIFICATION,
      });
      givenUser(cook);

      const result = await selectRole({ userId: "user-1", role: UserRole.COOK });

      expect(result).to.equal(cook);
      expect(updateUser.called).to.equal(false);
      expect(insertCook.firstCall.args[0]).to.deep.equal({ userId: "user-1" });
      expect(createBalance.calledOnce).to.equal(true);
      expect(release.calledOnce).to.equal(true);
    });

    it("should return 409 ONBOARDING_ROLE_ALREADY_SET when a concurrent request set another role first", async () => {
      // conditional update matches no row; the re-read shows the winner's role
      givenUser(rolePending(), makeUser({ role: UserRole.CUSTOMER }));
      updateUser.resolves({ affected: 0, raw: [] });

      const err = await selectRole({ userId: "user-1", role: UserRole.COOK }).catch((e) => e);

      expect(err.code).to.equal("onboarding_role_already_set");
      expect(insertCook.called).to.equal(false);
      expect(createBalance.called).to.equal(false);
      expect(release.calledOnce).to.equal(true);
    });
  });
});
