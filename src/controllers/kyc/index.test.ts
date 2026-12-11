import { expect } from "chai";
import sinon, { SinonStub } from "sinon";
import { UserRole, UserStatus } from "controllers/users/types_users";
import * as utilAuth from "controllers/auth/util_auth";
import * as redlockConfig from "configs/redlock";
import * as diditClient from "controllers/didit/client";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { DiditSessionStatus } from "controllers/didit/types_didit";
import {
  IdDocumentType,
  KycProvider,
  KycSteps,
  KycStepStatus,
} from "models/kyc/kyc.types";
import { IdDocumentEntity } from "models/idDocument/id_document.entity";
import { LivenessCheckEntity } from "models/livenessCheck/liveness_check.entity";
import { KycStepEntity } from "models/kyc/kyc_step.entity";
import {
  fakeQueryBuilder,
  FakeQueryBuilder,
  stubTransaction,
} from "test/helpers/db";
import { makeUser } from "test/helpers/fixtures";
import { stubConfigDefaults } from "test/helpers/stubs";
import {
  getKycStatus,
  startIdentityVerification,
  updateKitchenPhotos,
} from "./index";

function stubUser(role: UserRole) {
  return sinon
    .stub(utilAuth, "getUser")
    .resolves(makeUser({ role, status: UserStatus.PENDING_VERIFICATION }));
}

function stepRow(overrides: Partial<KycStepEntity>): KycStepEntity {
  return Object.assign(new KycStepEntity(), {
    id: "step-1",
    ownerId: "user-1",
    stepId: null,
    submittedAt: null,
    rejectionReason: null,
    adminId: null,
    ...overrides,
  });
}

const session = {
  session_id: "session-1",
  session_token: "tok123456789",
  url: "https://verify.didit.me/session/tok123456789",
  status: DiditSessionStatus.NOT_STARTED,
};

describe("KYC steps", () => {
  describe("getKycStatus", () => {
    it("should report every required cook step as NOT_STARTED before any write", async () => {
      stubUser(UserRole.COOK);
      sinon.stub(KycStepEntity, "findBy").resolves([]);

      const status = await getKycStatus("user-1");

      expect(status.steps.map((s) => s.step)).to.deep.equal([
        KycSteps.ADDRESS,
        KycSteps.ID_DOCUMENT,
        KycSteps.LIVENESS,
        KycSteps.KITCHEN_PHOTOS,
      ]);
      expect(
        status.steps.every((s) => s.status === KycStepStatus.NOT_STARTED),
      ).to.equal(true);
      expect(status.isComplete).to.equal(false);
    });

    it("should be complete for a rider once their 3 steps are VERIFIED", async () => {
      stubUser(UserRole.RIDER);
      sinon
        .stub(KycStepEntity, "findBy")
        .resolves(
          [KycSteps.ADDRESS, KycSteps.ID_DOCUMENT, KycSteps.LIVENESS].map(
            (step) => stepRow({ step, status: KycStepStatus.VERIFIED }),
          ),
        );

      const status = await getKycStatus("user-1");

      expect(status.steps).to.have.length(3);
      expect(status.isComplete).to.equal(true);
    });

    it("should not be complete for a cook missing KITCHEN_PHOTOS", async () => {
      stubUser(UserRole.COOK);
      sinon
        .stub(KycStepEntity, "findBy")
        .resolves(
          [KycSteps.ADDRESS, KycSteps.ID_DOCUMENT, KycSteps.LIVENESS].map(
            (step) => stepRow({ step, status: KycStepStatus.VERIFIED }),
          ),
        );

      expect((await getKycStatus("user-1")).isComplete).to.equal(false);
    });

    it("should refuse customers with 403", async () => {
      stubUser(UserRole.CUSTOMER);

      const err = await getKycStatus("user-1").catch((e) => e);

      expect(err.statusCode).to.equal(403);
      expect(err.code).to.equal("4026");
    });
  });

  describe("startIdentityVerification", () => {
    let insert: SinonStub;
    let save: SinonStub;
    let findLivenessCheck: SinonStub;
    let stepQueryBuilder: FakeQueryBuilder;
    let findSteps: SinonStub;
    let createSession: SinonStub;
    let findIdDocument: SinonStub;
    let acquire: SinonStub;
    let release: SinonStub;

    beforeEach(() => {
      insert = sinon.stub();
      insert
        .withArgs(IdDocumentEntity)
        .resolves({ identifiers: [{ id: "doc-1" }], raw: [] });
      insert
        .withArgs(KycStepEntity)
        .resolves({ identifiers: [{ id: "step-new" }], raw: [] });
      save = sinon
        .stub()
        .callsFake(async (_entity, values) => ({ ...values, id: values.id ?? "liveness-1" }));
      stepQueryBuilder = fakeQueryBuilder({ execute: { affected: 1, raw: [] } });
      stubTransaction({
        insert,
        save,
        createQueryBuilder: sinon.stub().returns(stepQueryBuilder),
      });
      acquire = sinon
        .stub(redlockConfig, "acquireRedlock")
        .resolves({ acquiredRedlock: "lock" as any, lockExists: false });
      release = sinon.stub(redlockConfig, "releaseRedlock").resolves(true);
      findSteps = sinon.stub(KycStepEntity, "findBy").resolves([]);
      findIdDocument = sinon.stub(IdDocumentEntity, "findOne").resolves(null);
      findLivenessCheck = sinon
        .stub(LivenessCheckEntity, "findOne")
        .resolves({ id: "liveness-1" } as LivenessCheckEntity);
      stubConfigDefaults();
      createSession = sinon
        .stub(diditClient, "startDiditSession")
        .resolves(session);
    });

    it("should create a Didit session, insert both records and move both steps to IN_PROGRESS under the lock", async () => {
      stubUser(UserRole.RIDER);

      const result = await startIdentityVerification(
        "user-1",
        IdDocumentType.INTERNATIONAL_PASSPORT,
      );

      expect(result).to.deep.equal({
        url: session.url,
        sessionToken: session.session_token,
        status: KycStepStatus.IN_PROGRESS,
      });
      expect(acquire.firstCall.args).to.deep.equal(["kyc:identity:user-1", 45000]);
      expect(release.calledOnceWith("lock")).to.equal(true);
      expect(createSession.firstCall.args[0]).to.deep.equal({
        userId: "user-1",
        docType: IdDocumentType.INTERNATIONAL_PASSPORT,
      });
      const metadata = {
        provider: KycProvider.DIDIT,
        sessionId: "session-1",
        url: session.url,
        status: KycStepStatus.IN_PROGRESS,
      };
      expect(insert.firstCall.args).to.deep.equal([
        IdDocumentEntity,
        {
          userId: "user-1",
          providerSessionId: "session-1",
          docType: IdDocumentType.INTERNATIONAL_PASSPORT,
          provider: KycProvider.DIDIT,
          providerStatus: KycStepStatus.IN_PROGRESS,
          metadata,
        },
      ]);
      expect(findLivenessCheck.firstCall.args[0]).to.deep.equal({
        where: { userId: "user-1" },
        select: { id: true },
      });
      expect(save.firstCall.args).to.deep.equal([
        LivenessCheckEntity,
        {
          id: "liveness-1",
          userId: "user-1",
          providerSessionId: "session-1",
          provider: KycProvider.DIDIT,
          providerStatus: KycStepStatus.IN_PROGRESS,
          metadata,
        },
      ]);
      expect(stepQueryBuilder.set.firstCall.args[0]).to.deep.equal({
        stepId: "doc-1",
        status: KycStepStatus.IN_PROGRESS,
      });
      expect(stepQueryBuilder.set.secondCall.args[0].stepId).to.equal("liveness-1");
      expect(insert.calledWith(KycStepEntity)).to.equal(false);
    });

    it("should insert the liveness check and step rows that do not exist yet", async () => {
      stubUser(UserRole.RIDER);
      stepQueryBuilder.execute.resolves({ affected: 0, raw: [] });
      findLivenessCheck.resolves(null);

      await startIdentityVerification("user-1", IdDocumentType.NATIONAL_ID);

      expect(save.firstCall.args[1].id).to.equal(undefined);
      expect(save.firstCall.args[1].userId).to.equal("user-1");

      const stepInserts = insert
        .getCalls()
        .filter((call) => call.args[0] === KycStepEntity)
        .map((call) => call.args[1]);
      expect(stepInserts).to.deep.equal([
        {
          ownerId: "user-1",
          step: KycSteps.ID_DOCUMENT,
          stepId: "doc-1",
          status: KycStepStatus.IN_PROGRESS,
        },
        {
          ownerId: "user-1",
          step: KycSteps.LIVENESS,
          stepId: "liveness-1",
          status: KycStepStatus.IN_PROGRESS,
        },
      ]);
    });

    it("should map a unique violation from a SUBMITTED step to 409 and release the lock", async () => {
      stubUser(UserRole.RIDER);
      stepQueryBuilder.execute.resolves({ affected: 0, raw: [] });
      insert
        .withArgs(KycStepEntity)
        .rejects(Object.assign(new Error("duplicate key"), { code: "23505" }));

      const err = await startIdentityVerification("user-1", IdDocumentType.NATIONAL_ID).catch(
        (e) => e,
      );

      expect(err.statusCode).to.equal(409);
      expect(err.code).to.equal("4029");
      expect(release.calledOnceWith("lock")).to.equal(true);
    });

    it("should tell the user verification is in progress when the lock is held", async () => {
      acquire.resolves({ acquiredRedlock: undefined, lockExists: true });

      const err = await startIdentityVerification("user-1", IdDocumentType.NATIONAL_ID).catch(
        (e) => e,
      );

      expect(err.statusCode).to.equal(409);
      expect(err.code).to.equal("4032");
      expect(createSession.called).to.equal(false);
      expect(release.called).to.equal(false);
    });

    it("should refuse before calling Didit when a step is SUBMITTED", async () => {
      stubUser(UserRole.RIDER);
      findSteps.resolves([
        stepRow({ step: KycSteps.LIVENESS, status: KycStepStatus.SUBMITTED }),
      ]);

      const err = await startIdentityVerification("user-1", IdDocumentType.NATIONAL_ID).catch((e) => e);

      expect(err.statusCode).to.equal(409);
      expect(createSession.called).to.equal(false);
      expect(release.calledOnceWith("lock")).to.equal(true);
    });

    it("should refuse before calling Didit when a step is VERIFIED", async () => {
      stubUser(UserRole.RIDER);
      findSteps.resolves([
        stepRow({ step: KycSteps.ID_DOCUMENT, status: KycStepStatus.VERIFIED }),
      ]);

      const err = await startIdentityVerification("user-1", IdDocumentType.NATIONAL_ID).catch((e) => e);

      expect(err.statusCode).to.equal(409);
      expect(createSession.called).to.equal(false);
    });

    it("should refuse before calling the provider when a non-rejected ID document exists", async () => {
      stubUser(UserRole.RIDER);
      findIdDocument.resolves({ id: "doc-9", providerStatus: KycStepStatus.IN_PROGRESS });

      const err = await startIdentityVerification("user-1", IdDocumentType.NATIONAL_ID).catch(
        (e) => e,
      );

      expect(err.statusCode).to.equal(409);
      expect(err.code).to.equal("4031");
      expect(findIdDocument.firstCall.args[0].where.userId).to.equal("user-1");
      expect(createSession.called).to.equal(false);
    });
  });

  describe("updateKitchenPhotos", () => {
    let save: SinonStub;
    let findProfile: SinonStub;
    let findStep: SinonStub;

    beforeEach(() => {
      save = sinon.stub();
      sinon
        .stub(CookProfileEntity, "save")
        .callsFake(async (values: any) => {
          save(CookProfileEntity, values);
          return { ...values, id: values.id ?? "cook-profile-new" };
        });
      sinon
        .stub(KycStepEntity, "save")
        .callsFake(async (values: any) => {
          save(KycStepEntity, values);
          return { ...values, id: values.id ?? "step-new" };
        });
      findProfile = sinon
        .stub(CookProfileEntity, "findOneBy")
        .resolves({ id: "cook-profile-1" } as CookProfileEntity);
      findStep = sinon.stub(KycStepEntity, "findOneBy").resolves(null);
    });

    it("should save the photos and create the KITCHEN_PHOTOS step as VERIFIED", async () => {
      stubUser(UserRole.COOK);

      const result = await updateKitchenPhotos("user-1", [
        "https://uploads.example.com/k.jpg",
      ]);

      expect(findProfile.firstCall.args[0]).to.deep.equal({ userId: "user-1" });
      expect(findStep.firstCall.args[0]).to.deep.equal({
        ownerId: "user-1",
        step: KycSteps.KITCHEN_PHOTOS,
      });
      expect(save.firstCall.args).to.deep.equal([
        CookProfileEntity,
        {
          id: "cook-profile-1",
          kitchenPhotoUrls: ["https://uploads.example.com/k.jpg"],
          userId: "user-1",
        },
      ]);
      expect(save.secondCall.args).to.deep.equal([
        KycStepEntity,
        {
          id: undefined,
          ownerId: "user-1",
          step: KycSteps.KITCHEN_PHOTOS,
          stepId: "cook-profile-1",
          status: KycStepStatus.VERIFIED,
        },
      ]);
      expect(result.kitchenPhotoUrls).to.deep.equal([
        "https://uploads.example.com/k.jpg",
      ]);
      expect(result.step.status).to.equal(KycStepStatus.VERIFIED);
    });

    it("should update the existing KITCHEN_PHOTOS step", async () => {
      stubUser(UserRole.COOK);
      findStep.resolves(stepRow({ id: "step-7", step: KycSteps.KITCHEN_PHOTOS }));

      await updateKitchenPhotos("user-1", ["https://uploads.example.com/k.jpg"]);

      expect(save.secondCall.args[1]).to.include({
        id: "step-7",
        status: KycStepStatus.VERIFIED,
      });
    });

    it("should refuse an empty photo list with 400 before any lookup", async () => {
      const getUserStub = stubUser(UserRole.COOK);

      const err = await updateKitchenPhotos("user-1", []).catch((e) => e);

      expect(err.statusCode).to.equal(400);
      expect(err.code).to.equal("4033");
      expect(getUserStub.called).to.equal(false);
      expect(save.called).to.equal(false);
    });

    it("should map a concurrent first write to 409", async () => {
      stubUser(UserRole.COOK);
      (KycStepEntity.save as unknown as SinonStub).rejects(
        Object.assign(new Error("duplicate key"), { code: "23505" }),
      );

      const err = await updateKitchenPhotos("user-1", ["https://uploads.example.com/k.jpg"]).catch(
        (e) => e,
      );

      expect(err.statusCode).to.equal(409);
      expect(err.code).to.equal("4029");
    });

    it("should refuse riders", async () => {
      stubUser(UserRole.RIDER);

      const err = await updateKitchenPhotos("user-1", [
        "https://uploads.example.com/k.jpg",
      ]).catch((e) => e);

      expect(err.statusCode).to.equal(403);
      expect(save.called).to.equal(false);
    });
  });
});
