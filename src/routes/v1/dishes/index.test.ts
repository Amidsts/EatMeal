import { expect } from "chai";
import express from "express";
import { Server } from "http";
import { AddressInfo } from "net";
import sinon from "sinon";
import { errorHandler } from "configs/errorHandler";
import { redisClient } from "configs/redis";
import { generateAccessToken } from "controllers/auth/util_auth";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { DishEntity } from "models/dishes/dishes.entity";
import { DietaryTag, DishStatus } from "models/dishes/dishes.types";
import { SessionEntity } from "models/session/session.entity";
import { UserEntity } from "models/users/users.entity";
import { makeSession, makeUser } from "test/helpers/fixtures";
import { stubConfigDefaults } from "test/helpers/stubs";
import { errors } from "utils/errors";
import { v1Routes } from "routes/v1";

const DISH_ID = "7f1d2c3b-4a5e-4f60-8a71-9b8c7d6e5f40";
const BODY = {
  name: "Jollof rice",
  description: "Smoky party jollof",
  portionDescription: "1 plate, 450g",
  defaultPrice: 2500.5,
  dietaryTags: [DietaryTag.NO_PORK],
  allergens: ["pepper"],
};

describe("/v1/cook/dishes", () => {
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
    return fetch(`http://127.0.0.1:${port}/v1/cook/dishes${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  it("should create a dish owned by the caller with a 6-dp money price", async () => {
    const save = sinon.stub(DishEntity, "save").callsFake(async (dish: any) => dish);

    const res = await call("POST", "", { ...BODY, cookId: "someone-else" });

    // unknown keys are rejected, so a cook cannot plant a dish on another cook
    expect(res.status).to.equal(400);

    const ok = await call("POST", "", BODY);
    expect(ok.status).to.equal(201);
    const saved = save.firstCall.args[0] as DishEntity;
    expect(saved.cookId).to.equal("cook-1");
    expect(saved.defaultPrice).to.equal("2500.500000");
    expect(saved.dietaryTags).to.deep.equal([DietaryTag.NO_PORK]);
  });

  it("should default tags and allergens to empty arrays", async () => {
    const save = sinon.stub(DishEntity, "save").callsFake(async (dish: any) => dish);
    const { dietaryTags, allergens, ...minimal } = BODY;

    const res = await call("POST", "", minimal);

    expect(res.status).to.equal(201);
    expect(save.firstCall.args[0]).to.include({ cookId: "cook-1" });
    expect((save.firstCall.args[0] as DishEntity).dietaryTags).to.deep.equal([]);
    expect((save.firstCall.args[0] as DishEntity).allergens).to.deep.equal([]);
  });

  for (const [label, patch] of [
    ["an unknown dietary tag", { dietaryTags: ["KETO"] }],
    ["a zero price", { defaultPrice: 0 }],
    ["a negative price", { defaultPrice: -5 }],
    ["a price with 3 decimals", { defaultPrice: 10.005 }],
    ["a price sent as a string", { defaultPrice: "2500" }],
    ["a name over 120 chars", { name: "x".repeat(121) }],
  ] as const) {
    it(`should reject ${label} with 400`, async () => {
      const save = sinon.stub(DishEntity, "save");
      const res = await call("POST", "", { ...BODY, ...patch });
      expect(res.status).to.equal(400);
      expect(save.called).to.equal(false);
    });
  }

  for (const [label, query] of [
    ["limit above 50", "?limit=51"],
    ["limit 0", "?limit=0"],
    ["a non-integer limit", "?limit=2.5"],
  ] as const) {
    it(`should reject a list request with ${label} with 400`, async () => {
      const res = await call("GET", query);
      expect(res.status).to.equal(400);
    });
  }

  it("should return 404 for a dish the caller does not own", async () => {
    const findOneBy = sinon.stub(DishEntity, "findOneBy").resolves(null);

    const res = await call("GET", `/${DISH_ID}`);

    expect(res.status).to.equal(404);
    expect(((await res.json()) as { code: string }).code).to.equal(errors.DISH_NOT_FOUND.code);
    expect(findOneBy.firstCall.args[0]).to.deep.equal({ id: DISH_ID, cookId: "cook-1" });
  });

  it("should reject a malformed dish id with 400", async () => {
    const res = await call("GET", "/not-a-uuid");
    expect(res.status).to.equal(400);
  });

  it("should reject an empty PATCH body with 400", async () => {
    const res = await call("PATCH", `/${DISH_ID}`, {});
    expect(res.status).to.equal(400);
  });

  function stubDishUpdateMatchesNoRow(status: DishStatus) {
    const builder = {
      update: () => builder,
      set: () => builder,
      where: () => builder,
      andWhere: () => builder,
      execute: async () => ({ affected: 0, raw: [], generatedMaps: [] }),
    };
    sinon.stub(DishEntity, "createQueryBuilder").returns(builder as any);
    sinon
      .stub(DishEntity, "findOneBy")
      .resolves(Object.assign(new DishEntity(), { id: DISH_ID, status }));
  }

  it("should map an archived dish on PATCH to 409 DISH_ARCHIVED", async () => {
    stubDishUpdateMatchesNoRow(DishStatus.ARCHIVED);

    const res = await call("PATCH", `/${DISH_ID}`, { name: "New" });

    expect(res.status).to.equal(409);
    expect(((await res.json()) as { code: string }).code).to.equal(errors.DISH_ARCHIVED.code);
  });

  it("should map an ACTIVE dish locked by orders on PATCH to 409 DISH_HAS_ACTIVE_ORDERS", async () => {
    stubDishUpdateMatchesNoRow(DishStatus.ACTIVE);

    const res = await call("PATCH", `/${DISH_ID}`, { name: "New" });

    expect(res.status).to.equal(409);
    expect(((await res.json()) as { code: string }).code).to.equal(
      errors.DISH_HAS_ACTIVE_ORDERS.code,
    );
  });

  it("should forbid a customer", async () => {
    userFindOne.resolves(makeUser({ id: "cook-1", role: UserRole.CUSTOMER }));
    const res = await call("GET");
    expect(res.status).to.equal(403);
  });

  it("should forbid a suspended cook from reading and creating", async () => {
    userFindOne.resolves(
      makeUser({ id: "cook-1", role: UserRole.COOK, status: UserStatus.SUSPENDED }),
    );
    const save = sinon.stub(DishEntity, "save");

    expect((await call("GET")).status).to.equal(403);
    expect((await call("POST", "", BODY)).status).to.equal(403);
    expect(save.called).to.equal(false);
  });

  it("should reject a request without a token with 401", async () => {
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/v1/cook/dishes`);
    expect(res.status).to.equal(401);
  });
});
