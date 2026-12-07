import { expect } from "chai";
import { RouteError } from "configs/errors";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { ensureUserIs } from "./ensureUserIs";
import { fakeNext, fakeReq, fakeRes } from "test/helpers/express";

const MESSAGES: Record<UserRole, string> = {
  [UserRole.CUSTOMER]: "user is not a customer",
  [UserRole.COOK]: "user is not a cook",
  [UserRole.RIDER]: "user is not a rider",
  [UserRole.ADMIN]: "user is not an admin",
  [UserRole.SYSTEM]: "user is not a system user",
};

describe("ensureUserIs() only lets users with the required role through", () => {
  for (const role of Object.values(UserRole)) {
    describe(`ensureUserIs(UserRole.${role}) allows only ${role} users`, () => {
      const message = MESSAGES[role];

      it(`should call next() without an error when the user is a ${role}`, () => {
        const next = fakeNext();
        ensureUserIs(role)(fakeReq({ userId: "u1", role, status: UserStatus.ACTIVE }), fakeRes(), next);
        expect(next.calledOnceWithExactly()).to.equal(true);
      });

      for (const other of [null, undefined, ...Object.values(UserRole).filter((r) => r !== role)]) {
        it(`should pass a 403 RouteError "${message}" to next() when the role is ${String(other)}`, () => {
          const next = fakeNext();
          ensureUserIs(role)(fakeReq({ userId: "u1", role: other, status: UserStatus.ACTIVE }), fakeRes(), next);
          expect(next.calledOnce).to.equal(true);
          const err = next.firstCall.args[0];
          expect(err).to.be.instanceOf(RouteError);
          expect(err.statusCode).to.equal(403);
          expect(err.message).to.equal(message);
        });
      }
    });
  }
});

describe("ensureUserIs(...roles) allows any of several roles", () => {
  const guard = ensureUserIs(UserRole.COOK, UserRole.RIDER);

  for (const role of [UserRole.COOK, UserRole.RIDER]) {
    it(`should call next() without an error when the user is a ${role}`, () => {
      const next = fakeNext();
      guard(fakeReq({ userId: "u1", role, status: UserStatus.ACTIVE }), fakeRes(), next);
      expect(next.calledOnceWithExactly()).to.equal(true);
    });
  }

  it("should pass a 403 RouteError naming every allowed role when the user holds none", () => {
    const next = fakeNext();
    guard(fakeReq({ userId: "u1", role: UserRole.CUSTOMER }), fakeRes(), next);
    const err = next.firstCall.args[0];
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(403);
    expect(err.message).to.equal("user is not a cook or a rider");
  });
});
