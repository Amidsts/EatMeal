import { expect } from "chai";
import sinon from "sinon";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import { redisClient } from "configs/redis";
import { rateLimitByEmail } from "./rateLimitByEmail";
import { fakeNext, fakeReq, fakeRes } from "test/helpers/express";

const EMAIL = "ada@example.com";

describe("rateLimitByEmail() limits requests per email address using a Redis counter", () => {
  let incr: sinon.SinonStub;
  let expire: sinon.SinonStub;

  beforeEach(() => {
    incr = sinon.stub(redisClient, "incr");
    expire = sinon.stub(redisClient, "expire").resolves(1);
  });

  async function run(max = 5, window?: number) {
    const next = fakeNext();
    await rateLimitByEmail("otp:verify", max, window)(
      fakeReq({ body: { email: EMAIL } }),
      fakeRes(),
      next,
    );
    return next;
  }

  it("should increment a counter keyed by scope and email, and start the expiry window on the first request", async () => {
    incr.resolves(1);

    const next = await run(5, 60);

    expect(incr.calledOnceWith(`rl:email:otp:verify:${EMAIL}`)).to.equal(true);
    expect(expire.calledOnceWith(`rl:email:otp:verify:${EMAIL}`, 60)).to.equal(
      true,
    );
    expect(next.calledOnceWithExactly()).to.equal(true);
  });

  it("should use a 30 minute window when no window is given", async () => {
    incr.resolves(1);
    await run();
    expect(expire.firstCall.args[1]).to.equal(30 * 60);
  });

  it("should not reset the expiry window on later requests within the window", async () => {
    incr.resolves(3);
    const next = await run();
    expect(expire.called).to.equal(false);
    expect(next.calledOnceWithExactly()).to.equal(true);
  });

  it("should allow the request when the count equals maxRequests", async () => {
    incr.resolves(5);
    const next = await run(5);
    expect(next.calledOnceWithExactly()).to.equal(true);
  });

  it("should pass a 429 RouteError to next() when the count exceeds maxRequests", async () => {
    incr.resolves(6);
    const next = await run(5);
    const err = next.firstCall.args[0];
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(429);
    expect(err.message).to.equal(errors.TOO_MANY_REQUESTS);
  });

  it("should pass a 400 error to next() without touching Redis when the body has no email", async () => {
    const next = fakeNext();
    await rateLimitByEmail("otp:verify", 5)(fakeReq(), fakeRes(), next);
    const err = next.firstCall.args[0];
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(400);
    expect(err.message).to.equal(errors.INVALID_CREDENTIAL);
    expect(incr.called).to.equal(false);
  });

  it("should pass the Redis error to next() when Redis fails", async () => {
    const failure = new Error("redis down");
    incr.rejects(failure);
    const next = await run();
    expect(next.calledOnceWithExactly(failure)).to.equal(true);
  });
});
