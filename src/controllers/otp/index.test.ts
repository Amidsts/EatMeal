import { expect } from "chai";
import sinon from "sinon";
import { redisClient } from "configs/redis";
import * as emailTemplates from "configs/mailgun/emailTemplates";
import { verifyOtp, sendOtp, OtpPurpose } from "./index";
import { generateOtp } from "./util_otp";
import { stubConfigDefaults } from "test/helpers/stubs";

const EMAIL = "ada@example.com";
const OTP_KEY = `AUTH:${EMAIL}`;

describe("OTP service that issues and consumes one-time codes", () => {
  beforeEach(() => stubConfigDefaults());

  describe("generateOtp()", () => {
    it("should return a 6 digit numeric code that does not start with 0", () => {
      for (let i = 0; i < 50; i++) {
        expect(generateOtp()).to.match(/^[1-9]\d{5}$/);
      }
    });
  });

  describe("sendOtp() stores a code and emails it", () => {
    let set: sinon.SinonStub;
    let send: sinon.SinonStub;

    beforeEach(() => {
      set = sinon.stub(redisClient, "set").resolves("OK");
      send = sinon.stub(emailTemplates, "sendOtpEmail").resolves();
    });

    it("should store the code under purpose and email for 60s and email it", async () => {
      await sendOtp({ purpose: OtpPurpose.AUTH, sendTo: EMAIL });

      const [to, code, ttlSeconds] = send.firstCall.args;
      expect(to).to.equal(EMAIL);
      expect(ttlSeconds).to.equal(60);
      expect(set.firstCall.args).to.deep.equal([OTP_KEY, code, "EX", 60]);
    });

    it("should replace an earlier code when issued again", async () => {
      await sendOtp({ purpose: OtpPurpose.AUTH, sendTo: EMAIL });
      await sendOtp({ purpose: OtpPurpose.AUTH, sendTo: EMAIL });

      expect(set.callCount).to.equal(2);
      expect(send.callCount).to.equal(2);
      expect(set.secondCall.args[1]).to.equal(send.secondCall.args[1]);
    });

    it("should return the length, type and lifetime of the code it generated", async () => {
      const details = await sendOtp({
        purpose: OtpPurpose.AUTH,
        sendTo: EMAIL,
      });

      const [, code, , ttlSeconds] = set.firstCall.args;
      expect(details).to.deep.equal({
        codeLength: code.length,
        codeType: "NUMERIC",
        expiresInSeconds: ttlSeconds,
      });
      expect(details.codeLength).to.equal(6);
    });

    it("should return without waiting for the email to be sent", async () => {
      send.returns(new Promise(() => {}));
      const details = await sendOtp({
        purpose: OtpPurpose.AUTH,
        sendTo: EMAIL,
      });
      expect(details.expiresInSeconds).to.equal(60);
    });

    it("should clear the code without throwing when the email cannot be sent", async () => {
      send.rejects(new Error("mailgun down"));
      const del = sinon.stub(redisClient, "del").resolves(1);

      await sendOtp({ purpose: OtpPurpose.AUTH, sendTo: EMAIL });
      await new Promise((resolve) => setImmediate(resolve));

      expect(del.firstCall.args).to.deep.equal([OTP_KEY]);
    });

    it("should throw and email nothing when the code cannot be stored", async () => {
      set.rejects(new Error("redis down"));

      const err = await sendOtp({
        purpose: OtpPurpose.AUTH,
        sendTo: EMAIL,
      }).catch((e) => e);

      expect(err.message).to.equal("redis down");
      expect(send.called).to.equal(false);
    });
  });

  describe("verifyOtp() verifies and deletes a code", () => {
    const consume = (code: string) =>
      verifyOtp({ purpose: OtpPurpose.AUTH, sendTo: EMAIL, code });

    it("should delete the code when it matches", async () => {
      sinon.stub(redisClient, "get").resolves("123456");
      const del = sinon.stub(redisClient, "del").resolves(1);

      await consume("123456");

      expect(del.firstCall.args).to.deep.equal([OTP_KEY]);
    });

    it("should throw OTP_EXPIRED when no code is stored", async () => {
      sinon.stub(redisClient, "get").resolves(null);
      const err = await consume("123456").catch((e) => e);
      expect(err.code).to.equal("otp_expired");
    });

    it("should throw OTP_EXPIRED when a concurrent request consumed the code first", async () => {
      sinon.stub(redisClient, "get").resolves("123456");
      sinon.stub(redisClient, "del").resolves(0);
      const err = await consume("123456").catch((e) => e);
      expect(err.code).to.equal("otp_expired");
    });

    it("should throw OTP_INVALID and keep the code when it does not match", async () => {
      sinon.stub(redisClient, "get").resolves("123456");
      const del = sinon.stub(redisClient, "del");

      const err = await consume("000000").catch((e) => e);

      expect(err.statusCode).to.equal(400);
      expect(err.code).to.equal("otp_invalid");
      expect(del.called).to.equal(false);
    });
  });
});
