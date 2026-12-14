import { expect } from "chai";
import sinon from "sinon";
import { RouteError } from "configs/errors";
import { UserRole, UserStatus } from "controllers/users/types_users";
import * as utilAuth from "controllers/auth/util_auth";
import { UserEntity } from "models/users/users.entity";
import { SessionRevokeReason } from "models/session/session.types";
import { changeUserStatus } from "./changeUserStatus";
import { makeUser } from "test/helpers/fixtures";

describe("changeUserStatus() moves a user between account statuses (02 §6.11)", () => {
  let findOneBy: sinon.SinonStub;
  let update: sinon.SinonStub;
  let revoke: sinon.SinonStub;

  function given(status: UserStatus) {
    findOneBy.resolves(makeUser({ status, role: UserRole.COOK }));
  }

  beforeEach(() => {
    findOneBy = sinon.stub(UserEntity, "findOneBy");
    update = sinon.stub(UserEntity, "update").resolves({ affected: 1 } as any);
    revoke = sinon.stub(utilAuth, "revokeSessions").resolves();
  });

  it("should activate a PENDING_VERIFICATION user with a conditional update", async () => {
    given(UserStatus.PENDING_VERIFICATION);

    await changeUserStatus({
      userId: "user-1",
      newStatus: UserStatus.ACTIVE,
    });

    const [where, set] = update.firstCall.args;
    expect(where).to.deep.equal({
      id: "user-1",
      status: UserStatus.PENDING_VERIFICATION,
    });
    expect(set.status).to.equal(UserStatus.ACTIVE);
    expect(set.activatedAt).to.be.instanceOf(Date);
    expect(revoke.called).to.equal(false);
  });

  it("should update the status, then revoke the sessions, when deactivating", async () => {
    given(UserStatus.ACTIVE);
    await changeUserStatus({
      userId: "user-1",
      newStatus: UserStatus.DEACTIVATED,
    });
    expect(revoke.firstCall.args).to.deep.equal([
      { userId: "user-1" },
      SessionRevokeReason.DEACTIVATED,
    ]);
    expect(update.calledBefore(revoke)).to.equal(true);
  });

  it("should not revoke the sessions when the status update fails", async () => {
    given(UserStatus.ACTIVE);
    update.rejects(new Error("db down"));
    const err = await changeUserStatus({
      userId: "user-1",
      newStatus: UserStatus.DEACTIVATED,
    }).catch((e) => e);
    expect(err.message).to.equal("db down");
    expect(revoke.called).to.equal(false);
  });

  it("should surface a revoke failure and leave the user DEACTIVATED", async () => {
    given(UserStatus.ACTIVE);
    revoke.rejects(new Error("db down"));
    const err = await changeUserStatus({
      userId: "user-1",
      newStatus: UserStatus.DEACTIVATED,
    }).catch((e) => e);
    expect(err.message).to.equal("db down");
    expect(update.calledOnce).to.equal(true);
    expect(update.firstCall.args[1].status).to.equal(UserStatus.DEACTIVATED);
  });

  it("should refuse to change a user that is already DEACTIVATED", async () => {
    given(UserStatus.DEACTIVATED);
    const err = await changeUserStatus({
      userId: "user-1",
      newStatus: UserStatus.ACTIVE,
    }).catch((e) => e);
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(409);
    expect(update.called).to.equal(false);
  });

  it("should refuse when the user already has the new status", async () => {
    given(UserStatus.ACTIVE);
    const err = await changeUserStatus({
      userId: "user-1",
      newStatus: UserStatus.ACTIVE,
    }).catch((e) => e);
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(409);
    expect(update.called).to.equal(false);
  });

  it("should refuse when a concurrent change moved the user first", async () => {
    given(UserStatus.ACTIVE);
    update.resolves({ affected: 0 });
    const err = await changeUserStatus({
      userId: "user-1",
      newStatus: UserStatus.DEACTIVATED,
    }).catch((e) => e);
    expect(err.statusCode).to.equal(409);
    expect(revoke.called).to.equal(false);
  });
});
