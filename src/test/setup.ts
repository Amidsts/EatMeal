process.env.NODE_ENV = "TEST";
process.env.JWT_ACCESS_TOKEN_SECRET = "test-jwt-secret-0123456789abcdef";
process.env.REDIS_URL = "redis://127.0.0.1:6399";
process.env.KYC_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.YOUVERIFY_WEBHOOK_SECRET = "test-youverify-webhook-secret";
process.env.KYC_UPLOAD_ALLOWED_HOSTS = "uploads.example.com,*.tmpfiles.test";

import chai from "chai";
import chaiAsPromised from "chai-as-promised";
import sinon from "sinon";
import winston from "winston";
import { redisClient } from "configs/redis";

chai.use(chaiAsPromised);

redisClient.disconnect();

const loggingSandbox = sinon.createSandbox();
loggingSandbox
  .stub(winston.transports.Console.prototype, "log")
  .callsFake((_info: unknown, callback?: () => void) => callback?.());

export const mochaHooks = {
  afterEach() {
    sinon.restore();
  },
};
