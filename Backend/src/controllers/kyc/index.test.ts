import { expect } from "chai";
import sinon from "sinon";
import { RouteError } from "configs/errors";
import * as redlockConfig from "configs/redlock";
import { UserRole, UserStatus } from "controllers/users/types_users";
import * as utilAuth from "controllers/auth/util_auth";
import * as statusCtrl from "controllers/users/changeUserStatus";
import { UserEntity } from "models/users/users.entity";
import { KycSubmissionEntity } from "models/kycSubmission/kyc_submission.entity";
import {
  GovernmentIdType,
  KycStatus,
} from "models/kycSubmission/kyc_submission.types";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { RiderProfileEntity } from "models/riderProfile/rider_profile.entity";
import { VehicleType } from "models/address/address.types";
import { decryptKycValue } from "utils/crypto";
import {
  approveKycSubmission,
  isKycComplete,
  rejectKycSubmission,
  requiredFields,
  setKycGovernmentDocument,
  setKycKitchenPhotos,
  setKycSelfie,
} from "./index";
import { fakeManager, fakeRepo, stubTransaction } from "test/helpers/db";
import { makeUser } from "test/helpers/fixtures";
import { stubConfigDefaults } from "test/helpers/stubs";

const SELFIE = "11111111-1111-1111-1111-111111111111";
const PHOTO_1 = "22222222-2222-2222-2222-222222222222";
const PHOTO_2 = "33333333-3333-3333-3333-333333333333";

function submission(overrides: Partial<KycSubmissionEntity> = {}) {
  return Object.assign(new KycSubmissionEntity(), {
    id: "sub-1",
    userId: "user-1",
    status: KycStatus.IN_PROGRESS,
    governmentIdType: GovernmentIdType.NIN,
    governmentIdLast4: "8901",
    selfieMediaId: SELFIE,
    kitchenPhotoMediaIds: [PHOTO_1, PHOTO_2],
    pickupAddress: "1 Allen Ave, Ikeja, Lagos",
    ...overrides,
  });
}

describe("KYC controller (02 §6.6)", () => {
  beforeEach(() => stubConfigDefaults());

  describe("requiredFields() / isKycComplete()", () => {
    it("should waive the plate number for bicycles only", () => {
      expect(requiredFields(UserRole.RIDER, VehicleType.BICYCLE)).to.not.include(
        "plateNumber",
      );
      expect(requiredFields(UserRole.RIDER, VehicleType.MOTORCYCLE)).to.include(
        "plateNumber",
      );
    });

    it("should ask cooks for ID, selfie, kitchen photos and a pickup address", () => {
      expect(requiredFields(UserRole.COOK)).to.have.members([
        "governmentIdType",
        "governmentIdLast4",
        "selfieMediaId",
        "kitchenPhotoMediaIds",
        "pickupAddress",
      ]);
    });

    it("should need at least two kitchen photos for a cook", () => {
      expect(isKycComplete(submission(), UserRole.COOK)).to.equal(true);
      expect(
        isKycComplete(submission({ kitchenPhotoMediaIds: [PHOTO_1] }), UserRole.COOK),
      ).to.equal(false);
    });

    it("should complete a bicycle rider without a plate number", () => {
      const rider = submission({ vehicleType: VehicleType.BICYCLE });
      expect(isKycComplete(rider, UserRole.RIDER)).to.equal(true);
      expect(
        isKycComplete({ ...rider, vehicleType: VehicleType.CAR }, UserRole.RIDER),
      ).to.equal(false);
    });
  });

  describe("per-field KYC updates", () => {
    let repo: ReturnType<typeof fakeRepo> & { create: sinon.SinonStub };
    let getUser: sinon.SinonStub;
    let acquire: sinon.SinonStub;
    let release: sinon.SinonStub;

    beforeEach(() => {
      getUser = sinon
        .stub(utilAuth, "getUser")
        .resolves(
          makeUser({ role: UserRole.COOK, status: UserStatus.PENDING_VERIFICATION }),
        );
      repo = Object.assign(fakeRepo(), {
        create: sinon.stub().callsFake((entity) => entity),
      });
      repo.save.callsFake(async (entity) => ({
        ...entity,
        id: "sub-1",
        status: KycStatus.PENDING,
        kitchenPhotoMediaIds: [],
      }));
      stubTransaction(fakeManager(new Map<unknown, any>([[KycSubmissionEntity, repo]])));
      sinon.stub(KycSubmissionEntity, "findOne").resolves(submission());
      acquire = sinon
        .stub(redlockConfig, "acquireRedlock")
        .resolves({ acquiredRedlock: "lock" as any, lockExists: false });
      release = sinon.stub(redlockConfig, "releaseRedlock").resolves(true);
    });

    it("should create a PENDING submission on first write, then mark it IN_PROGRESS", async () => {
      await setKycSelfie("user-1", SELFIE);

      expect(acquire.firstCall.args[0]).to.equal("kyc:update:user-1");
      expect(repo.save.firstCall.args[0]).to.deep.equal({ userId: "user-1" });
      const [where, set] = repo.update.firstCall.args;
      expect(where.id).to.equal("sub-1");
      expect(where.status.value).to.deep.equal([
        KycStatus.PENDING,
        KycStatus.IN_PROGRESS,
      ]);
      expect(set).to.include({
        selfieMediaId: SELFIE,
        status: KycStatus.IN_PROGRESS,
      });
      expect(release.calledOnceWithExactly("lock" as any)).to.equal(true);
    });

    it("should store only the encrypted ID number plus last4", async () => {
      await setKycGovernmentDocument("user-1", {
        governmentIdType: GovernmentIdType.NIN,
        governmentIdNumber: "123 4567 8901",
      });

      const set = repo.update.firstCall.args[1];
      expect(set).to.include({
        governmentIdType: GovernmentIdType.NIN,
        governmentIdLast4: "8901",
      });
      expect(set).to.not.have.property("governmentIdNumber");
      expect(decryptKycValue(set.governmentIdNumberEncrypted)).to.equal("12345678901");
    });

    it("should mark the submission COMPLETED once the last required field is filled", async () => {
      repo.findOneBy.resolves(submission({ kitchenPhotoMediaIds: [PHOTO_1] }));

      await setKycKitchenPhotos("user-1", [PHOTO_1, PHOTO_2]);

      expect(repo.save.called).to.equal(false);
      const set = repo.update.firstCall.args[1];
      expect(set.status).to.equal(KycStatus.COMPLETED);
      expect(set.submittedAt).to.be.instanceOf(Date);
    });

    it("should refuse changes once the submission is COMPLETED", async () => {
      repo.findOneBy.resolves(submission({ status: KycStatus.COMPLETED }));

      const err = await setKycSelfie("user-1", SELFIE).catch((e) => e);

      expect(err).to.be.instanceOf(RouteError);
      expect(err.code).to.equal("4019");
      expect(repo.update.called).to.equal(false);
      expect(release.calledOnce).to.equal(true);
    });

    it("should refuse while another update holds the lock", async () => {
      acquire.resolves({ acquiredRedlock: undefined as any, lockExists: true });
      const err = await setKycSelfie("user-1", SELFIE).catch((e) => e);
      expect(err.statusCode).to.equal(409);
      expect(repo.update.called).to.equal(false);
    });

    it("should refuse a user who is no longer PENDING_VERIFICATION", async () => {
      getUser.resolves(makeUser({ role: UserRole.COOK, status: UserStatus.ACTIVE }));
      const err = await setKycSelfie("user-1", SELFIE).catch((e) => e);
      expect(err.code).to.equal("4022");
      expect(acquire.called).to.equal(false);
    });
  });

  describe("approveKycSubmission()", () => {
    it("should approve a COMPLETED submission, verify the profile and activate the user in one transaction", async () => {
      sinon.stub(KycSubmissionEntity, "findOne").resolves(
        submission({
          status: KycStatus.COMPLETED,
          user: makeUser({ role: UserRole.COOK }),
        }),
      );
      sinon.stub(KycSubmissionEntity, "findOneBy").resolves(submission());
      const subRepo = fakeRepo();
      const cookRepo = fakeRepo();
      const userRepo = Object.assign(fakeRepo(), {
        findOneOrFail: sinon
          .stub()
          .resolves(makeUser({ status: UserStatus.PENDING_VERIFICATION })),
      });
      const manager = fakeManager(
        new Map<unknown, any>([
          [KycSubmissionEntity, subRepo],
          [CookProfileEntity, cookRepo],
          [RiderProfileEntity, fakeRepo()],
          [UserEntity, userRepo],
        ]),
      );
      stubTransaction(manager);
      const change = sinon.stub(statusCtrl, "changeUserStatus").resolves({} as any);

      await approveKycSubmission("admin-1", "sub-1");

      const [where, set] = subRepo.update.firstCall.args;
      expect(where).to.deep.equal({ id: "sub-1", status: KycStatus.COMPLETED });
      expect(set).to.deep.equal({ status: KycStatus.APPROVED, reviewedBy: "admin-1" });
      expect(cookRepo.update.firstCall.args[1].verifiedAt).to.be.instanceOf(Date);
      expect(change.firstCall.args[0]).to.include({
        userId: "user-1",
        to: UserStatus.ACTIVE,
        actorId: "admin-1",
      });
      expect(change.firstCall.args[1]).to.equal(manager);
    });

    it("should refuse when the submission is not COMPLETED", async () => {
      sinon
        .stub(KycSubmissionEntity, "findOne")
        .resolves(submission({ user: makeUser({ role: UserRole.COOK }) }));
      const subRepo = fakeRepo();
      subRepo.update.resolves({ affected: 0, raw: [] });
      stubTransaction(fakeManager(new Map<unknown, any>([[KycSubmissionEntity, subRepo]])));

      const err = await approveKycSubmission("admin-1", "sub-1").catch((e) => e);
      expect(err.statusCode).to.equal(409);
    });
  });

  describe("rejectKycSubmission()", () => {
    it("should reject only a COMPLETED submission and store the note", async () => {
      sinon.stub(KycSubmissionEntity, "findOneBy").resolves(submission());
      const update = sinon
        .stub(KycSubmissionEntity, "update")
        .resolves({ affected: 1 } as any);

      await rejectKycSubmission("admin-1", "sub-1", { note: "ID is blurry" });

      expect(update.firstCall.args).to.deep.equal([
        { id: "sub-1", status: KycStatus.COMPLETED },
        {
          status: KycStatus.REJECTED,
          reviewedBy: "admin-1",
          rejectionNote: "ID is blurry",
        },
      ]);
    });
  });
});
