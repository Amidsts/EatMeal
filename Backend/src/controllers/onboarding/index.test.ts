import { expect } from "chai";
import sinon from "sinon";
import { UserRole } from "controllers/users/types_users";
import { UserEntity } from "models/users/users.entity";
import { RoleApplicationEntity } from "models/roleApplication/role_application.entity";
import { completeOnboarding } from "./index";
import { OnboardingIntent } from "./types_onboarding";
import {
  fakeManager,
  fakeRepo,
  stubTransaction,
} from "test/helpers/db";
import { makeUser } from "test/helpers/fixtures";

describe("Onboarding controller", () => {
  describe("completeOnboarding() gives a new user a role and stores their role application", () => {
    let userRepo: ReturnType<typeof fakeRepo>;
    let applicationRepo: ReturnType<typeof fakeRepo>;
    let findUser: sinon.SinonStub;
    let transaction: sinon.SinonStub;

    beforeEach(() => {
      userRepo = fakeRepo();
      applicationRepo = fakeRepo();
      applicationRepo.save.callsFake(async (a) => ({ ...a, id: "app-1" }));
      transaction = stubTransaction(
        fakeManager(
          new Map<unknown, any>([
            [UserEntity, userRepo],
            [RoleApplicationEntity, applicationRepo],
          ]),
        ),
      );
      findUser = sinon.stub(UserEntity, "findOneBy");
    });

    function givenUserWithoutRole(savedRole: UserRole) {
      findUser.onFirstCall().resolves(makeUser({ role: null }));
      findUser.onSecondCall().resolves(makeUser({ role: savedRole }));
    }

    function roleUpdate() {
      const [where, set] = userRepo.update.firstCall.args;
      return { id: where.id, roleIsNull: where.role.type === "isNull", set };
    }

    it("should return the user unchanged when they already have a role", async () => {
      const user = makeUser({ role: UserRole.COOK });
      findUser.resolves(user);

      const result = await completeOnboarding({
        userId: "user-1",
        intent: OnboardingIntent.ORDER,
      });

      expect(transaction.called).to.equal(false);
      expect(result).to.deep.equal({ user, onboardingSteps: [] });
    });

    it("should make the user a CUSTOMER and create no application when the intent is ORDER", async () => {
      givenUserWithoutRole(UserRole.CUSTOMER);

      const result = await completeOnboarding({
        userId: "user-1",
        intent: OnboardingIntent.ORDER,
      });

      expect(roleUpdate()).to.deep.equal({
        id: "user-1",
        roleIsNull: true,
        set: { role: UserRole.CUSTOMER },
      });
      expect(applicationRepo.save.called).to.equal(false);
      expect(result.user.role).to.equal(UserRole.CUSTOMER);
      expect(result.roleApplication).to.equal(undefined);
      expect(result.onboardingSteps).to.deep.equal([]);
    });

    it("should make the user a COOK and save a kitchen application when the intent is COOK", async () => {
      givenUserWithoutRole(UserRole.COOK);
      const cookApplication = { kitchenName: "Ada's Kitchen" };

      const result = await completeOnboarding({
        userId: "user-1",
        sessionId: "session-1",
        intent: OnboardingIntent.COOK,
        cookApplication,
      });

      expect(roleUpdate().set).to.deep.equal({ role: UserRole.COOK });
      expect(applicationRepo.save.firstCall.args[0]).to.deep.equal({
        userId: "user-1",
        kitchenName: "Ada's Kitchen",
        plateNumber: undefined,
        metadata: {
          userId: "user-1",
          sessionId: "session-1",
          intent: OnboardingIntent.COOK,
          cookApplication,
          riderApplication: undefined,
        },
      });
      expect(result.roleApplication).to.deep.include({
        id: "app-1",
        userId: "user-1",
        kitchenName: "Ada's Kitchen",
      });
      expect(result.user.role).to.equal(UserRole.COOK);
      expect(result.onboardingSteps).to.deep.equal([]);
    });

    it("should make the user a RIDER and save their plate number when the intent is RIDER", async () => {
      givenUserWithoutRole(UserRole.RIDER);

      const result = await completeOnboarding({
        userId: "user-1",
        intent: OnboardingIntent.RIDER,
        riderApplication: { plateNumber: "LAG-123" },
      });

      expect(roleUpdate().set).to.deep.equal({ role: UserRole.RIDER });
      expect(applicationRepo.save.firstCall.args[0]).to.deep.include({
        userId: "user-1",
        kitchenName: undefined,
        plateNumber: "LAG-123",
      });
      expect(result.roleApplication).to.deep.include({
        id: "app-1",
        plateNumber: "LAG-123",
      });
      expect(result.user.role).to.equal(UserRole.RIDER);
      expect(result.onboardingSteps).to.deep.equal([]);
    });

    it("should create no application when a concurrent request set the user's role first", async () => {
      givenUserWithoutRole(UserRole.CUSTOMER);
      userRepo.update.resolves({ affected: 0 });

      const result = await completeOnboarding({
        userId: "user-1",
        intent: OnboardingIntent.COOK,
        cookApplication: { kitchenName: "Late Kitchen" },
      });

      expect(applicationRepo.save.called).to.equal(false);
      expect(result.roleApplication).to.equal(undefined);
      expect(result.user.role).to.equal(UserRole.CUSTOMER);
      expect(result.onboardingSteps).to.deep.equal([]);
    });
  });
});
