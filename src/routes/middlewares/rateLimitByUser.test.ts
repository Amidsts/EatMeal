import { expect } from "chai";
import sinon from "sinon";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import { redisClient } from "configs/redis";
import { rateLimitByUser } from "./rateLimitByUser";
import { fakeNext, fakeReq, fakeRes } from "test/helpers/express";

describe("rateLimitByUser() limits requests per signed-in user using a Redis counter", () => {
  let incr: sinon.SinonStub;
  let expire: sinon.SinonStub;

  beforeEach(() => {
    incr = sinon.stub(redisClient, "incr");
    expire = sinon.stub(redisClient, "expire").resolves(1);
  });

  async function run(userId: string | undefined, max = 5, window?: number) {
    const next = fakeNext();
    await rateLimitByUser("geo:reverse", max, window)(
      fakeReq({ userId }) as any,
      fakeRes(),
      next,
    );
    return next;
  }

  it("should count per scope and user, and start the window on the first request", async () => {
    incr.resolves(1);

    const next = await run("user-1", 5, 30);

    expect(incr.calledOnceWith("rl:user:geo:reverse:user-1")).to.equal(true);
    expect(expire.calledOnceWith("rl:user:geo:reverse:user-1", 30)).to.equal(true);
    expect(next.calledOnceWithExactly()).to.equal(true);
  });

  it("should use a 60 second window when no window is given", async () => {
    incr.resolves(1);
    await run("user-1");
    expect(expire.firstCall.args[1]).to.equal(60);
  });

  it("should keep separate counters for separate users", async () => {
    incr.resolves(1);
    await run("user-1");
    await run("user-2");
    expect(incr.firstCall.args[0]).to.not.equal(incr.secondCall.args[0]);
  });

  it("should allow the request when the count equals maxRequests", async () => {
    incr.resolves(5);
    const next = await run("user-1", 5);
    expect(expire.called).to.equal(false);
    expect(next.calledOnceWithExactly()).to.equal(true);
  });

  it("should pass a 429 RouteError to next() when the count exceeds maxRequests", async () => {
    incr.resolves(6);
    const next = await run("user-1", 5);
    const err = next.firstCall.args[0];
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(429);
    expect(err.message).to.equal(errors.TOO_MANY_REQUESTS.message);
  });

  it("should pass a 401 error to next() without touching Redis when there is no user", async () => {
    const next = await run(undefined);
    const err = next.firstCall.args[0];
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(401);
    expect(incr.called).to.equal(false);
  });

  it("should pass the Redis error to next() when Redis fails", async () => {
    const failure = new Error("redis down");
    incr.rejects(failure);
    const next = await run("user-1");
    expect(next.calledOnceWithExactly(failure)).to.equal(true);
  });
});
