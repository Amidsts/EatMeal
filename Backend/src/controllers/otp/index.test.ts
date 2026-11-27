import { expect } from "chai";
import sinon from "sinon";
import { InternalError, RouteError } from "configs/errors";
import { redisClient } from "configs/redis";
import { errors } from "utils/errors";
import { UserEntity } from "models/users/users.entity";
import * as utilAuth from "controllers/auth/util_auth";
import { OnboardingStepName } from "controllers/onboarding";
import { createOtp, resendOtp, verifyAuthOtp } from "./index";
import { generateOtp } from "./util_otp";
import { makeUser } from "test/helpers/fixtures";

const EMAIL = "ada@example.com";
const KEY = `otp:auth:${EMAIL}`;
const tokens = {
  accessToken: "access",
  refreshToken: "refresh",
  refreshTokenExpiresAt: new Date("2026-02-01T00:00:00Z"),
};

describe("OTP controller that creates, verifies and resends login codes", () => {
  describe("generateOtp() generates a login code", () => {
    it("should return a 6 digit numeric code that does not start with 0", () => {
      for (let i = 0; i < 50; i++) {
        expect(generateOtp()).to.match(/^[1-9]\d{5}$/);
      }
    });
  });

  describe("createOtp() stores a new login code in Redis", () => {
    it("should store the code with a 5 minute expiry only when no code is pending (SET NX EX 300)", async () => {
      const set = sinon.stub(redisClient, "set").resolves("OK");

      const result = await createOtp(EMAIL);

      expect(result).to.equal(undefined);
      const [key, code, ex, ttl, nx] = set.firstCall.args as unknown[];
      expect(key).to.equal(KEY);
      expect(code).to.match(/^\d{6}$/);
      expect([ex, ttl, nx]).to.deep.equal(["EX", 300, "NX"]);
    });

    it("should throw 429 with the seconds left when a code is still pending", async () => {
      sinon.stub(redisClient, "set").resolves(null);
      sinon.stub(redisClient, "ttl").resolves(42);

      const err = await createOtp(EMAIL).catch((e) => e);

      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(429);
      expect(err.message).to.equal(errors.OTP_ALREADY_SENT(42));
    });

    it("should report a wait of 1 second when Redis returns no remaining TTL", async () => {
      sinon.stub(redisClient, "set").resolves(null);
      sinon.stub(redisClient, "ttl").resolves(-1);

      const err = await createOtp(EMAIL).catch((e) => e);

      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(429);
      expect(err.message).to.equal(errors.OTP_ALREADY_SENT(1));
    });
  });

  describe("verifyAuthOtp() checks a login code and starts a session", () => {
    let get: sinon.SinonStub;
    let del: sinon.SinonStub;
    let prepare: sinon.SinonStub;

    beforeEach(() => {
      get = sinon.stub(redisClient, "get").resolves("123456");
      del = sinon.stub(redisClient, "del").resolves(1);
      prepare = sinon.stub(utilAuth, "prepareLoginToken").resolves(tokens);
    });

    it("should throw without reading the code when the email is not registered", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);

      const err = await verifyAuthOtp(EMAIL, "123456").catch((e) => e);

      expect(err).to.be.instanceOf(InternalError);
      expect(err.statusCode).to.equal(500);
      expect(err.message).to.equal(errors.ACCOUNT_NOT_FOUND);
      expect(get.called).to.equal(false);
    });

    it("should throw OTP_INVALID and keep the stored code when the code is wrong", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());

      const err = await verifyAuthOtp(EMAIL, "000000").catch((e) => e);

      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(422);
      expect(err.message).to.equal(errors.OTP_INVALID);
      expect(del.called).to.equal(false);
      expect(prepare.called).to.equal(false);
    });

    it("should throw OTP_INVALID when no code is pending for the email", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
      get.resolves(null);

      const err = await verifyAuthOtp(EMAIL, "123456").catch((e) => e);

      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(422);
      expect(err.message).to.equal(errors.OTP_INVALID);
      expect(prepare.called).to.equal(false);
    });

    it("should delete the code before creating the session so it cannot be reused", async () => {
      const user = makeUser();
      sinon.stub(UserEntity, "findOneBy").resolves(user);

      const result = await verifyAuthOtp(EMAIL, "123456");

      expect(get.calledOnceWith(KEY)).to.equal(true);
      expect(del.calledOnceWith(KEY)).to.equal(true);
      expect(del.calledBefore(prepare)).to.equal(true);
      expect(result).to.deep.equal({ user, onboardingSteps: [], ...tokens });
    });

    it("should mark the email verified and return the updated user when it was unverified", async () => {
      const unverified = makeUser({ emailVerified: false });
      const verified = makeUser({ emailVerified: true });
      sinon.stub(UserEntity, "findOneBy").resolves(unverified);
      const update = sinon.stub(UserEntity, "updateUser").resolves(verified);

      const result = await verifyAuthOtp(EMAIL, "123456");

      expect(update.firstCall.args).to.deep.equal([
        { id: "user-1" },
        { emailVerified: true },
      ]);
      expect(result.user).to.equal(verified);
      expect(prepare.firstCall.args[0]).to.equal(verified);
    });

    it("should not update the user when the email is already verified", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
      const update = sinon.stub(UserEntity, "updateUser");

      await verifyAuthOtp(EMAIL, "123456");

      expect(update.called).to.equal(false);
    });

    it("should return the pending onboarding steps when the user has no role", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser({ role: null }));

      const { onboardingSteps } = await verifyAuthOtp(EMAIL, "123456");

      expect(onboardingSteps.map((s) => s.step)).to.deep.equal([
        OnboardingStepName.CHOOSE_INTENT,
        OnboardingStepName.ROLE_APPLICATION,
      ]);
    });

    it("should return no onboarding steps when the user already has a role", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());

      const { onboardingSteps } = await verifyAuthOtp(EMAIL, "123456");

      expect(onboardingSteps).to.deep.equal([]);
    });
  });

  describe("resendOtp() sends a new login code", () => {
    it("should throw and store no code when the email is not registered", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(null);
      const set = sinon.stub(redisClient, "set");

      const err = await resendOtp(EMAIL).catch((e) => e);

      expect(err).to.be.instanceOf(InternalError);
      expect(err.message).to.equal(errors.ACCOUNT_NOT_FOUND);
      expect(set.called).to.equal(false);
    });

    it("should store and send a new code when the email is registered", async () => {
      sinon.stub(UserEntity, "findOneBy").resolves(makeUser());
      const set = sinon.stub(redisClient, "set").resolves("OK");

      const result = await resendOtp(EMAIL);

      expect(set.firstCall.args[0]).to.equal(KEY);
      expect(result).to.deep.equal({
        message: "OTP code has been sent to your email",
      });
    });
  });
});
