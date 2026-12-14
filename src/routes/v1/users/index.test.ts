import { expect } from "chai";
import express from "express";
import { Server } from "http";
import { AddressInfo } from "net";
import sinon from "sinon";
import { errorHandler } from "configs/errorHandler";
import { generateAccessToken } from "controllers/auth/util_auth";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { SessionEntity } from "models/session/session.entity";
import { UserEntity } from "models/users/users.entity";
import { makeSession, makeUser } from "test/helpers/fixtures";
import { stubConfigDefaults } from "test/helpers/stubs";
import { v1Routes } from "routes/v1";

describe("GET /v1/users/me and /v1/users/me/sessions", () => {
  let server: Server;
  let token: string;
  let findSessions: sinon.SinonStub;

  beforeEach(async () => {
    stubConfigDefaults();
    token = await generateAccessToken({
      data: { userId: "user-1", sessionId: "session-1" },
    });
    sinon.stub(SessionEntity, "findOne").resolves(makeSession());
    findSessions = sinon.stub(SessionEntity, "find").resolves([makeSession()]);

    const app = express().use("/v1", v1Routes).use(errorHandler);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => resolve());
    });
  });

  afterEach(() => server.close());

  function givenUser(status: UserStatus, role: UserRole | null) {
    const user = makeUser({ status, role: role as UserRole });
    sinon.stub(UserEntity, "findOne").resolves(user);
    sinon.stub(UserEntity, "findOneBy").resolves(user);
  }

  function get(path: string, headers: Record<string, string> = {}) {
    const { port } = server.address() as AddressInfo;
    return fetch(`http://127.0.0.1:${port}/v1/users${path}`, { headers });
  }

  for (const [status, role] of [
    [UserStatus.ROLE_PENDING, null],
    [UserStatus.PENDING_VERIFICATION, UserRole.COOK],
    [UserStatus.ACTIVE, UserRole.CUSTOMER],
    [UserStatus.SUSPENDED, UserRole.RIDER],
  ] as const) {
    it(`should return the signed-in user when they are ${status}`, async () => {
      givenUser(status, role);

      const res = await get("/me", { authorization: `Bearer ${token}` });
      const body: any = await res.json();

      expect(res.status).to.equal(200);
      expect(body).to.include({ id: "user-1", status, role });
    });
  }

  it("should return only the caller's active sessions", async () => {
    givenUser(UserStatus.ACTIVE, UserRole.CUSTOMER);

    const res = await get("/me/sessions", { authorization: `Bearer ${token}` });
    const body: any = await res.json();

    expect(res.status).to.equal(200);
    expect(body.map((s: any) => s.id)).to.deep.equal(["session-1"]);
    const { where, select } = findSessions.firstCall.args[0];
    expect(where.userId).to.equal("user-1");
    expect(where.revokedAt.type).to.equal("isNull");
    expect(where.expiresAt.type).to.equal("moreThan");
    expect(Object.keys(select)).to.deep.equal([
      "id",
      "deviceName",
      "platform",
      "appVersion",
      "lastUsedAt",
    ]);
  });

  for (const path of ["/me", "/me/sessions"]) {
    it(`should return 401 for ${path} without a token`, async () => {
      expect((await get(path)).status).to.equal(401);
    });
  }
});
