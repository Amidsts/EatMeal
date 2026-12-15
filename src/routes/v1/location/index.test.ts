import { expect } from "chai";
import express from "express";
import { Server } from "http";
import { AddressInfo } from "net";
import sinon from "sinon";
import { errorHandler } from "configs/errorHandler";
import { redisClient } from "configs/redis";
import { googleGeocoding } from "configs/locationLibray/google";
import { generateAccessToken } from "controllers/auth/util_auth";
import { ConfigKeys } from "controllers/config/configKeys";
import { SessionEntity } from "models/session/session.entity";
import { UserEntity } from "models/users/users.entity";
import { makeSession, makeUser } from "test/helpers/fixtures";
import { stubConfigDefaults } from "test/helpers/stubs";
import { errors } from "utils/errors";
import { v1Routes } from "routes/v1";

const LEKKI = {
  street: "12 Admiralty Way",
  city: "Lekki",
  state: "Lagos",
  country: "Nigeria",
  formattedAddress: "12 Admiralty Way, Lekki Phase 1, Lagos, Nigeria",
};

describe("GET /v1/geo/reverse proxies reverse geocoding with a Redis cache", () => {
  let server: Server;
  let token: string;
  let redisGet: sinon.SinonStub;
  let redisSet: sinon.SinonStub;
  let incr: sinon.SinonStub;
  let reverse: sinon.SinonStub;

  beforeEach(async () => {
    stubConfigDefaults();
    token = await generateAccessToken({
      data: { userId: "user-1", sessionId: "session-1" },
    });
    sinon.stub(SessionEntity, "findOne").resolves(makeSession());
    sinon.stub(UserEntity, "findOne").resolves(makeUser());
    redisGet = sinon.stub(redisClient, "get").resolves(null);
    redisSet = sinon.stub(redisClient, "set").resolves("OK");
    incr = sinon.stub(redisClient, "incr").resolves(1);
    sinon.stub(redisClient, "expire").resolves(1);
    reverse = sinon.stub(googleGeocoding, "reverse").resolves(LEKKI);

    const app = express().use("/v1", v1Routes).use(errorHandler);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
  });

  afterEach(() => server.close());

  function get(query: string, auth = true) {
    const { port } = server.address() as AddressInfo;
    return fetch(`http://127.0.0.1:${port}/v1/geo/reverse${query}`, {
      headers: auth ? { authorization: `Bearer ${token}` } : {},
    });
  }

  it("should call the provider with 5-decimal coordinates and cache the result", async () => {
    const res = await get("?lat=6.4474123&lng=3.4746789");

    expect(res.status).to.equal(200);
    expect(await res.json()).to.deep.equal(LEKKI);
    expect(reverse.calledOnceWithExactly(6.44741, 3.47468)).to.equal(true);
    expect(
      redisSet.calledOnceWith(
        "geo:reverse:6.44741:3.47468",
        JSON.stringify(LEKKI),
        "EX",
        604800,
      ),
    ).to.equal(true);
  });

  it("should serve a cached result without calling the provider", async () => {
    redisGet
      .withArgs("geo:reverse:6.44741:3.47468")
      .resolves(JSON.stringify(LEKKI));

    const res = await get("?lat=6.44741&lng=3.47468");

    expect(res.status).to.equal(200);
    expect(await res.json()).to.deep.equal(LEKKI);
    expect(reverse.called).to.equal(false);
    expect(redisSet.called).to.equal(false);
  });

  it("should give points within the same 5-decimal cell the same cache key", async () => {
    await get("?lat=6.447411&lng=3.474679");
    await get("?lat=6.447414&lng=3.474681");

    expect(redisGet.firstCall.args[0]).to.equal(redisGet.secondCall.args[0]);
  });

  for (const [name, setup] of [
    ["the provider fails", () => reverse.rejects(new Error("REQUEST_DENIED"))],
    ["the provider finds no address", () => reverse.resolves(null)],
  ] as const) {
    it(`should return 503 GEO_LOOKUP_FAILED and cache nothing when ${name}`, async () => {
      setup();

      const res = await get("?lat=6.4474&lng=3.4746");
      const body: any = await res.json();

      expect(res.status).to.equal(503);
      expect(body.code).to.equal(errors.GEO_LOOKUP_FAILED.code);
      expect(redisSet.called).to.equal(false);
    });
  }

  for (const query of [
    "?lat=91&lng=3.4",
    "?lat=6.4&lng=-181",
    "?lat=6.4",
    "?lat=abc&lng=3.4",
  ]) {
    it(`should reject invalid coordinates ${query} with 400`, async () => {
      const res = await get(query);

      expect(res.status).to.equal(400);
      expect(reverse.called).to.equal(false);
    });
  }

  it("should return 401 without a token", async () => {
    const res = await get("?lat=6.4474&lng=3.4746", false);

    expect(res.status).to.equal(401);
    expect(reverse.called).to.equal(false);
  });

  it("should return 429 once the user is over the per-minute limit", async () => {
    incr.resolves(31);

    const res = await get("?lat=6.4474&lng=3.4746");

    expect(res.status).to.equal(429);
    expect(incr.calledOnceWith("rl:user:geo:reverse:user-1")).to.equal(true);
    expect(reverse.called).to.equal(false);
  });
});

describe("GET /v1/service-areas lists the cities we serve", () => {
  let server: Server;
  let config: ReturnType<typeof stubConfigDefaults>;

  beforeEach(async () => {
    config = stubConfigDefaults();
    const app = express().use("/v1", v1Routes).use(errorHandler);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
  });

  afterEach(() => server.close());

  function get() {
    const { port } = server.address() as AddressInfo;
    return fetch(`http://127.0.0.1:${port}/v1/service-areas`);
  }

  it("should return the configured cities sorted by name, without a token", async () => {
    config.array
      .withArgs(ConfigKeys.SERVICE_AREA_CITIES)
      .resolves(["Lagos", "Abuja", "Ibadan"]);

    const res = await get();

    expect(res.status).to.equal(200);
    expect(await res.json()).to.deep.equal(["Abuja", "Ibadan", "Lagos"]);
  });

  it("should fall back to the seeded default when the key has no row", async () => {
    const res = await get();

    expect(await res.json()).to.deep.equal(["Lagos"]);
  });
});
