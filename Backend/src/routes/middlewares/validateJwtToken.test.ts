import { expect } from "chai";
import sinon from "sinon";
import jwt from "jsonwebtoken";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import { UserRole, UserStatus } from "controllers/users/types_users";
import * as utilAuth from "controllers/auth/util_auth";
import { SessionEntity } from "models/session/session.entity";
import { UserEntity } from "models/users/users.entity";
import { validateJwtToken } from "./validateJwtToken";
import { makeSession, makeUser } from "test/helpers/fixtures";
import { fakeNext, fakeReq, fakeRes } from "test/helpers/express";
import { IRequest } from "utils/types";

function bearer(data: { userId?: string; sessionId?: string }) {
  return `Bearer ${utilAuth.generateAccessToken({ data: data as any })}`;
}

describe("validateJwtToken() authenticates requests using the Bearer access token", () => {
  let findSession: sinon.SinonStub;
  let findUser: sinon.SinonStub;
  let revoke: sinon.SinonStub;

  beforeEach(() => {
    findSession = sinon.stub(SessionEntity, "findOneBy").resolves(makeSession());
    findUser = sinon
      .stub(UserEntity, "findOne")
      .resolves(makeUser({ role: UserRole.COOK }));
    revoke = sinon.stub(utilAuth, "revokeActiveSessions").resolves();
  });

  async function run(authorization?: string, method = "GET") {
    const req = fakeReq({
      method,
      headers: authorization ? { authorization } : {},
    });
    const next = fakeNext();
    await validateJwtToken(req, fakeRes(), next);
    return { req: req as IRequest, next };
  }

  function expect401(next: sinon.SinonStub, message: string) {
    const err = next.firstCall.args[0];
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(401);
    expect(err.message).to.equal(message);
  }

  it("should attach userId, sessionId and role to the request when the token and session are valid", async () => {
    const { req, next } = await run(bearer({ userId: "user-1", sessionId: "session-1" }));

    expect(next.calledOnceWithExactly()).to.equal(true);
    expect(req.userId).to.equal("user-1");
    expect(req.sessionId).to.equal("session-1");
    expect(req.role).to.equal(UserRole.COOK);
    expect(findSession.firstCall.args[0]).to.deep.equal({
      id: "session-1",
      revoked: false,
    });
  });

  it("should pass a 401 INVALID_TOKEN error to next() when no Authorization header is sent", async () => {
    const { req, next } = await run();
    expect401(next, errors.INVALID_TOKEN);
    expect(req.userId).to.equal(undefined);
  });

  it("should pass a JsonWebTokenError to next() when the token signature has been tampered with", async () => {
    const { next } = await run(`${bearer({ userId: "user-1", sessionId: "session-1" })}x`);
    const err = next.firstCall.args[0];
    expect(err).to.be.instanceOf(jwt.JsonWebTokenError);
    expect(err.message).to.equal("invalid signature");
  });

  it("should pass a 401 RouteError to next() when the token has expired", async () => {
    const clock = sinon.useFakeTimers(new Date("2026-01-01T00:00:00Z"));
    const header = bearer({ userId: "user-1", sessionId: "session-1" });
    clock.tick(16 * 60 * 1000);

    const { next } = await run(header);

    expect401(next, errors.INVALID_TOKEN);
  });

  for (const [label, data] of [
    ["userId", { sessionId: "session-1" }],
    ["sessionId", { userId: "user-1" }],
  ] as const) {
    it(`should return 401 without looking up the session when the token has no ${label}`, async () => {
      const { next } = await run(bearer(data));
      expect401(next, errors.SESSION_EXPIRED);
      expect(findSession.called).to.equal(false);
    });
  }

  it("should return 401 when the session is revoked or does not exist", async () => {
    findSession.resolves(null);
    const { next } = await run(bearer({ userId: "user-1", sessionId: "session-1" }));
    expect401(next, errors.SESSION_EXPIRED);
  });

  it("should return 401 when the token's user no longer exists", async () => {
    findUser.resolves(null);
    const { next } = await run(bearer({ userId: "user-1", sessionId: "session-1" }));
    expect401(next, errors.SESSION_EXPIRED);
  });

  it("should return 401 when the session belongs to a different user", async () => {
    findSession.resolves(makeSession({ userId: "someone-else" }));
    const { next } = await run(bearer({ userId: "user-1", sessionId: "session-1" }));
    expect401(next, errors.SESSION_EXPIRED);
  });

  it("should revoke the session and return 401 when the session has expired", async () => {
    findSession.resolves(makeSession({ expiresAt: new Date(Date.now() - 1000) }));

    const { next } = await run(bearer({ userId: "user-1", sessionId: "session-1" }));

    expect401(next, errors.SESSION_EXPIRED);
    expect(revoke.calledOnceWith({ id: "session-1" })).to.equal(true);
  });

  it("should reject the token when it was issued for a different audience", async () => {
    const token = utilAuth.generateAccessToken({
      data: { userId: "user-1", sessionId: "session-1" },
      audience: "app-users" as any,
    });
    const { next } = await run(`Bearer ${token}`);
    const err = next.firstCall.args[0];
    expect(err).to.be.instanceOf(jwt.JsonWebTokenError);
    expect(err.message).to.equal("jwt audience invalid. expected: web-users");
  });

  describe("account status gate", () => {
    const header = () => bearer({ userId: "user-1", sessionId: "session-1" });

    function expect403(next: sinon.SinonStub, message: string) {
      const err = next.firstCall.args[0];
      expect(err).to.be.instanceOf(RouteError);
      expect(err.statusCode).to.equal(403);
      expect(err.message).to.equal(message);
    }

    it("should select the user's status along with the role", async () => {
      await run(header());
      expect(findUser.firstCall.args[0].select).to.deep.equal({
        id: true,
        role: true,
        status: true,
      });
    });

    it("should let a SUSPENDED user through on a GET request", async () => {
      findUser.resolves(makeUser({ status: UserStatus.SUSPENDED }));
      const { req, next } = await run(header(), "GET");
      expect(next.calledOnceWithExactly()).to.equal(true);
      expect(req.userId).to.equal("user-1");
    });

    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      it(`should reject a SUSPENDED user with 403 on a ${method} request`, async () => {
        findUser.resolves(makeUser({ status: UserStatus.SUSPENDED }));
        const { req, next } = await run(header(), method);
        expect403(next, errors.ACCOUNT_SUSPENDED);
        expect(req.userId).to.equal(undefined);
        expect(revoke.called).to.equal(false);
      });
    }

    it("should revoke every session and return 403 for a DEACTIVATED user, even on GET", async () => {
      findUser.resolves(makeUser({ status: UserStatus.DEACTIVATED }));
      const { req, next } = await run(header(), "GET");
      expect403(next, errors.ACCOUNT_DEACTIVATED);
      expect(revoke.calledOnceWithExactly({ userId: "user-1" })).to.equal(true);
      expect(req.userId).to.equal(undefined);
    });
  });
});
