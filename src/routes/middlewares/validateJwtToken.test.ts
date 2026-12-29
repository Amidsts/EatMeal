import { expect } from "chai";
import sinon from "sinon";
import jwt from "jsonwebtoken";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import { UserRole, UserStatus } from "controllers/users/types_users";
import * as utilAuth from "controllers/auth/util_auth";
import { UserEntity } from "models/users/users.entity";
import { SessionRevokeReason } from "models/session/session.types";
import { validateJwtToken } from "./validateJwtToken";
import { ensureUserIs, ensureUserIsOnboarding } from "./ensureUserIs";
import { fakeNext, fakeReq, fakeRes } from "test/helpers/express";
import { IRequest } from "utils/types";
import { stubConfigDefaults } from "test/helpers/stubs";

async function bearer(data: { userId?: string; sessionId?: string }) {
  return `Bearer ${await utilAuth.generateAccessToken({ data: data as any })}`;
}

describe("validateJwtToken() authenticates requests using the Bearer access token", () => {
  let revoked: sinon.SinonStub;
  let state: sinon.SinonStub;
  let revoke: sinon.SinonStub;

  beforeEach(() => {
    stubConfigDefaults();
    revoked = sinon.stub(utilAuth, "isSessionRevoked").resolves(false);
    state = sinon
      .stub(UserEntity, "findOne")
      .resolves({ role: UserRole.COOK, status: UserStatus.ACTIVE } as any);
    revoke = sinon.stub(utilAuth, "revokeSessions").resolves([]);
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

  const valid = () => bearer({ userId: "user-1", sessionId: "session-1" });

  it("should attach userId, sessionId, role and status when the token and session are valid", async () => {
    const { req, next } = await run(await valid());

    expect(next.calledOnceWithExactly()).to.equal(true);
    expect(req).to.include({
      userId: "user-1",
      sessionId: "session-1",
      role: UserRole.COOK,
      status: UserStatus.ACTIVE,
    });
    expect(revoked.firstCall.args[0]).to.equal("session-1");
    expect(state.firstCall.args[0]).to.deep.equal({
      select: { id: true, role: true, status: true },
      where: { id: "user-1" },
    });
  });

  it("should pass 401 INVALID_TOKEN when no Authorization header is sent", async () => {
    const { req, next } = await run();
    const err = next.firstCall.args[0];
    expect(err.statusCode).to.equal(401);
    expect(err.message).to.equal(errors.INVALID_TOKEN.message);
    expect(req.userId).to.equal(undefined);
  });

  it("should pass a JsonWebTokenError when the signature has been tampered with", async () => {
    const { next } = await run(`${await valid()}x`);
    expect(next.firstCall.args[0]).to.be.instanceOf(jwt.JsonWebTokenError);
  });

  it("should pass 401 INVALID_TOKEN when the token has expired", async () => {
    const clock = sinon.useFakeTimers(new Date("2026-01-01T00:00:00Z"));
    const header = await valid();
    clock.tick(16 * 60 * 1000);
    const { next } = await run(header);
    expect(next.firstCall.args[0].statusCode).to.equal(401);
  });

  it("should pass 401 SESSION_EXPIRED as soon as the session is revoked", async () => {
    revoked.resolves(true);
    const { next } = await run(await valid());
    const err = next.firstCall.args[0];
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(401);
    expect(err.code).to.equal("session_expired");
  });

  it("should pass 401 when the user no longer exists", async () => {
    state.resolves(null);
    const { next } = await run(await valid());
    expect(next.firstCall.args[0].code).to.equal("session_expired");
  });

  it("should revoke every session and pass 403 for a DEACTIVATED account", async () => {
    state.resolves({ role: UserRole.CUSTOMER, status: UserStatus.DEACTIVATED } as any);
    const { next } = await run(await valid());
    expect(revoke.firstCall.args).to.deep.equal([
      { userId: "user-1" },
      SessionRevokeReason.DEACTIVATED,
    ]);
    expect(next.firstCall.args[0].statusCode).to.equal(403);
    expect(next.firstCall.args[0].code).to.equal("auth_account_deactivated");
  });

  it("should let a SUSPENDED account read but not write", async () => {
    state.resolves({ role: UserRole.CUSTOMER, status: UserStatus.SUSPENDED } as any);
    expect((await run(await valid(), "GET")).next.calledOnceWithExactly()).to.equal(
      true,
    );

    const { next } = await run(await valid(), "POST");
    expect(next.firstCall.args[0].message).to.equal(errors.ACCOUNT_SUSPENDED.message);
  });
});

describe("ensureUserIs() / ensureUserIsOnboarding() gate routes on role and status", () => {
  function run(
    guard: ReturnType<typeof ensureUserIs>,
    role: UserRole | null,
    status: UserStatus,
  ) {
    const next = fakeNext();
    guard(fakeReq({ userId: "user-1", role, status }), fakeRes(), next);
    return next.firstCall.args[0];
  }

  it("should allow an ACTIVE user holding the role", () => {
    expect(
      run(ensureUserIs([UserRole.COOK]), UserRole.COOK, UserStatus.ACTIVE),
    ).to.equal(undefined);
  });

  it("should reject a user without the role with 403", () => {
    const err = run(
      ensureUserIs([UserRole.COOK]),
      UserRole.CUSTOMER,
      UserStatus.ACTIVE,
    );
    expect(err.statusCode).to.equal(403);
    expect(err.message).to.equal("user is not a cook");
  });

  it("should reject a PENDING_VERIFICATION cook on ordinary cook routes with ACCOUNT_NOT_ACTIVE", () => {
    const err = run(
      ensureUserIs([UserRole.COOK]),
      UserRole.COOK,
      UserStatus.PENDING_VERIFICATION,
    );
    expect(err.statusCode).to.equal(403);
    expect(err.code).to.equal("account_not_active");
  });

  it("should let a PENDING_VERIFICATION cook through onboarding routes", () => {
    expect(
      run(
        ensureUserIsOnboarding(UserRole.COOK),
        UserRole.COOK,
        UserStatus.PENDING_VERIFICATION,
      ),
    ).to.equal(undefined);
  });

  it("should let a SUSPENDED user through (validateJwtToken limits them to reads)", () => {
    expect(
      run(ensureUserIs([UserRole.RIDER]), UserRole.RIDER, UserStatus.SUSPENDED),
    ).to.equal(undefined);
  });
});
