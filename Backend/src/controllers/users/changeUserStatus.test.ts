import { expect } from "chai";
import sinon from "sinon";
import { RouteError } from "configs/errors";
import { UserRole, UserStatus } from "controllers/users/types_users";
import * as utilAuth from "controllers/auth/util_auth";
import { UserEntity } from "models/users/users.entity";
import { OutboxEntity } from "models/outbox/outbox.entity";
import { SessionRevokeReason } from "models/session/session.types";
import { changeUserStatus } from "./changeUserStatus";
import { fakeManager, fakeRepo, stubTransaction } from "test/helpers/db";
import { makeUser } from "test/helpers/fixtures";

describe("changeUserStatus() moves a user between account statuses (02 §6.11)", () => {
  let userRepo: ReturnType<typeof fakeRepo>;
  let outboxRepo: ReturnType<typeof fakeRepo>;
  let manager: ReturnType<typeof fakeManager>;
  let revoke: sinon.SinonStub;

  function given(status: UserStatus) {
    userRepo.findOne.resolves(makeUser({ status, role: UserRole.COOK }));
  }

  beforeEach(() => {
    userRepo = fakeRepo();
    outboxRepo = fakeRepo();
    manager = fakeManager(
      new Map<unknown, any>([
        [UserEntity, userRepo],
        [OutboxEntity, outboxRepo],
      ]),
    );
    stubTransaction(manager);
    revoke = sinon.stub(utilAuth, "revokeSessions").resolves([]);
  });


  it("should activate a PENDING_VERIFICATION user with a conditional update", async () => {
    given(UserStatus.PENDING_VERIFICATION);

    await changeUserStatus({
      userId: "user-1",
      to: UserStatus.ACTIVE,
      reason: "KYC_APPROVED",
    });

    const [where, set] = userRepo.update.firstCall.args;
    expect(where).to.deep.equal({
      id: "user-1",
      status: UserStatus.PENDING_VERIFICATION,
    });
    expect(set.status).to.equal(UserStatus.ACTIVE);
    expect(set.activatedAt).to.be.instanceOf(Date);
  });

  it("should revoke the session when deactivating", async () => {
    given(UserStatus.ACTIVE);
    await changeUserStatus({
      userId: "user-1",
      to: UserStatus.DEACTIVATED,
      reason: "ADMIN",
    });
    expect(revoke.firstCall.args.slice(0, 2)).to.deep.equal([
      { userId: "user-1" },
      SessionRevokeReason.DEACTIVATED,
    ]);
  });

  it("should refuse a transition that is not allowed (DEACTIVATED is terminal)", async () => {
    given(UserStatus.DEACTIVATED);
    const err = await changeUserStatus({
      userId: "user-1",
      to: UserStatus.ACTIVE,
      reason: "x",
    }).catch((e) => e);
    expect(err).to.be.instanceOf(RouteError);
    expect(err.statusCode).to.equal(409);
    expect(userRepo.update.called).to.equal(false);
  });

  it("should refuse when a concurrent change moved the user first", async () => {
    given(UserStatus.ACTIVE);
    userRepo.update.resolves({ affected: 0 });
    const err = await changeUserStatus({
      userId: "user-1",
      to: UserStatus.SUSPENDED,
      reason: "x",
    }).catch((e) => e);
    expect(err.statusCode).to.equal(409);
    expect(outboxRepo.save.called).to.equal(false);
  });
});
