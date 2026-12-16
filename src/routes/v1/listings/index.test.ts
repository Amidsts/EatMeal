import { expect } from "chai";
import express from "express";
import { Server } from "http";
import { AddressInfo } from "net";
import sinon from "sinon";
import { errorHandler } from "configs/errorHandler";
import { redisClient } from "configs/redis";
import { generateAccessToken } from "controllers/auth/util_auth";
import { UserRole } from "controllers/users/types_users";
import { ListingEntity } from "models/listings/listings.entity";
import { SessionEntity } from "models/session/session.entity";
import { UserEntity } from "models/users/users.entity";
import { makeSession, makeUser } from "test/helpers/fixtures";
import { stubConfigDefaults } from "test/helpers/stubs";
import { errors } from "utils/errors";
import { v1Routes } from "routes/v1";

const LISTING_ID = "7f1d2c3b-4a5e-4f60-8a71-9b8c7d6e5f40";
const BODY = {
  dishId: "1a2b3c4d-4a5e-4f60-8a71-9b8c7d6e5f40",
  deliveryDate: "2026-12-18",
  orderDeadline: "2026-12-17T13:00",
  pickupWindowStart: "2026-12-18T12:00",
  pickupWindowEnd: "2026-12-18T14:00",
  maxPortion: 10,
  maxPortionsPerOrder: 3,
};

describe("/v1/cook/listings", () => {
  let server: Server;
  let token: string;
  let userFindOne: sinon.SinonStub;

  beforeEach(async () => {
    stubConfigDefaults();
    token = await generateAccessToken({
      data: { userId: "cook-1", sessionId: "session-1" },
    });
    sinon.stub(SessionEntity, "findOne").resolves(makeSession({ userId: "cook-1" }));
    userFindOne = sinon
      .stub(UserEntity, "findOne")
      .resolves(makeUser({ id: "cook-1", role: UserRole.COOK }));
    sinon.stub(redisClient, "get").resolves(null);

    const app = express().use(express.json()).use("/v1", v1Routes).use(errorHandler);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
  });

  afterEach(() => server.close());

  function call(method: string, path = "", body?: unknown) {
    const { port } = server.address() as AddressInfo;
    return fetch(`http://127.0.0.1:${port}/v1/cook/listings${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  for (const [label, patch] of [
    ["a missing dishId", { dishId: undefined }],
    ["an impossible delivery date", { deliveryDate: "2026-02-30" }],
    ["a delivery date with a time", { deliveryDate: "2026-12-18T00:00:00Z" }],
    ["a non-ISO deadline", { orderDeadline: "tomorrow" }],
    ["a deadline with seconds", { orderDeadline: "2026-12-17T13:00:00" }],
    ["a deadline with a UTC marker", { orderDeadline: "2026-12-17T12:00Z" }],
    ["a deadline with an offset", { orderDeadline: "2026-12-17T13:00+01:00" }],
    ["an impossible pickup start", { pickupWindowStart: "2026-12-18T25:00" }],
    ["a pickup end without a time", { pickupWindowEnd: "2026-12-18" }],
    ["a zero portion cap", { maxPortion: 0 }],
    ["a fractional max per order", { maxPortionsPerOrder: 1.5 }],
    ["a price with 3 decimals", { price: 10.005 }],
    ["a client-set status", { status: "OPEN" }],
  ] as const) {
    it(`should reject a create with ${label} with 400`, async () => {
      const res = await call("POST", "", { ...BODY, ...patch });
      expect(res.status).to.equal(400);
    });
  }

  it("should pass local date-times to the controller as the strings sent", async () => {
    const controllers = await import("controllers/listings");
    const create = sinon.stub(controllers, "createListing").resolves({} as any);

    const res = await call("POST", "", BODY);

    expect(res.status).to.equal(200);
    expect(create.firstCall.args[1]).to.include({
      orderDeadline: "2026-12-17T13:00",
      pickupWindowStart: "2026-12-18T12:00",
      pickupWindowEnd: "2026-12-18T14:00",
    });
  });

  it("should pass the delivery date to the controller as the calendar date string", async () => {
    const controllers = await import("controllers/listings");
    const create = sinon.stub(controllers, "createListing").resolves({} as any);

    const res = await call("POST", "", BODY);

    expect(res.status).to.equal(200);
    expect(create.firstCall.args[1].deliveryDate).to.equal("2026-12-18");
  });

  const UPDATE_BODY = {
    version: 1,
    deliveryDate: "2026-12-18",
    orderDeadline: "2026-12-17T13:00",
    pickupWindowStart: "2026-12-18T12:00",
    pickupWindowEnd: "2026-12-18T14:00",
    price: 2500,
    maxPortion: 10,
    maxPortionsPerOrder: 3,
  };

  for (const field of Object.keys(UPDATE_BODY)) {
    it(`should reject a PUT without ${field} with 400`, async () => {
      const res = await call("PUT", `/${LISTING_ID}`, {
        ...UPDATE_BODY,
        [field]: undefined,
      });
      expect(res.status).to.equal(400);
    });
  }

  it("should reject a PUT of ids, pickup fields, status, or dish fields", async () => {
    for (const extra of [
      { cookId: "cook-2" },
      { listingId: LISTING_ID },
      { pickupCity: "Abuja" },
      { status: "OPEN" },
      { reservedPortions: 0 },
      { title: "x" },
      { allergens: ["peanuts"] },
    ]) {
      expect(
        (await call("PUT", `/${LISTING_ID}`, { ...UPDATE_BODY, ...extra })).status,
      ).to.equal(400);
    }
  });

  it("should pass the caller and the path listing id to the controller with the body", async () => {
    const controllers = await import("controllers/listings");
    const update = sinon.stub(controllers, "updateListing").resolves({} as any);

    const res = await call("PUT", `/${LISTING_ID}`, UPDATE_BODY);

    expect(res.status).to.equal(200);
    expect(update.firstCall.args[0]).to.deep.equal({
      cookId: "cook-1",
      listingId: LISTING_ID,
      ...UPDATE_BODY,
    });
  });

  it("should not route PATCH any more", async () => {
    expect((await call("PATCH", `/${LISTING_ID}`, UPDATE_BODY)).status).to.equal(404);
  });

  it("should reject a publish without version", async () => {
    expect((await call("POST", `/${LISTING_ID}/publish`, {})).status).to.equal(400);
  });

  it("should reject a malformed list date", async () => {
    expect((await call("GET", "?startDate=18-12-2026")).status).to.equal(400);
  });

  it("should reject the old from/to list params", async () => {
    expect((await call("GET", "?from=2026-12-18")).status).to.equal(400);
    expect((await call("GET", "?to=2026-12-18")).status).to.equal(400);
  });

  it("should return 404 LISTING_NOT_FOUND for a listing the caller does not own", async () => {
    const findOneBy = sinon.stub(ListingEntity, "findOneBy").resolves(null);

    const res = await call("GET", `/${LISTING_ID}`);

    expect(res.status).to.equal(404);
    expect(((await res.json()) as { code: string }).code).to.equal(
      errors.LISTING_NOT_FOUND.code,
    );
    expect(findOneBy.firstCall.args[0]).to.deep.equal({ id: LISTING_ID, cookId: "cook-1" });
  });

  it("should forbid a customer", async () => {
    userFindOne.resolves(makeUser({ id: "cook-1", role: UserRole.CUSTOMER }));
    expect((await call("GET")).status).to.equal(403);
  });

  it("should reject a request without a token with 401", async () => {
    const { port } = server.address() as AddressInfo;
    expect((await fetch(`http://127.0.0.1:${port}/v1/cook/listings`)).status).to.equal(401);
  });
});
