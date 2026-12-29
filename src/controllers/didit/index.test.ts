import crypto from "crypto";
import { expect } from "chai";
import sinon, { SinonStub } from "sinon";
import * as media from "controllers/media";
import * as kyc from "controllers/kyc";
import * as userStatus from "controllers/users/changeUserStatus";
import { UserStatus } from "controllers/users/types_users";
import { IdDocumentEntity } from "models/idDocument/id_document.entity";
import { KycSteps, KycStepStatus } from "models/kyc/kyc.types";
import { KycStepEntity } from "models/kyc/kyc_step.entity";
import { LivenessCheckEntity } from "models/livenessCheck/liveness_check.entity";
import { DiditWebhookEventEntity } from "models/diditWebhookEvent/didit_webhook_event.entity";
import { decryptText } from "utils/encryption";
import { Country } from "utils/types";
import * as queues from "workers/queues/diditQueue";
import { AppDataSource } from "models/datasource";
import { fakeManager, fakeRepo, FakeRepo } from "test/helpers/db";
import * as client from "./client";
import {
  processDiditWebhookEvent,
  queueDiditWebhookEvent,
  mapSessionStatus,
  UNSUPPORTED_COUNTRY_REASON,
  verifyDiditSignature,
} from "./index";
import { DiditDecisionResponse, DiditSessionStatus } from "./types_didit";

const SECRET = "test-didit-webhook-secret";

function sign(body: Buffer) {
  return crypto.createHmac("sha256", SECRET).update(body).digest("hex");
}

const createdAt = 1_800_000_000;

function webhookEvent(
  status: DiditSessionStatus,
  overrides: Record<string, unknown> = {},
) {
  return {
    id: "evt-row-1",
    processedAt: null,
    payload: {
      event_id: "evt-1",
      webhook_type: "status.updated",
      created_at: createdAt,
      session_id: "session-1",
      status,
      vendor_data: "user-1",
      ...overrides,
    },
  };
}

function approvedDecision(
  overrides: Partial<DiditDecisionResponse> = {},
): DiditDecisionResponse {
  return {
    session_id: "session-1",
    status: DiditSessionStatus.APPROVED,
    vendor_data: "user-1",
    id_verifications: [
      {
        status: "Approved",
        document_number: "A12345678",
        date_of_issue: "2022-01-10",
        expiration_date: "2032-01-09",
        issuing_state: "NGA",
        front_image: "https://media.didit.test/front.jpg",
        back_image: "https://media.didit.test/back.jpg",
        portrait_image: "https://media.didit.test/portrait.jpg",
        warnings: [],
      },
    ],
    liveness_checks: [
      {
        status: "Approved",
        score: 97.5,
        reference_image: "https://media.didit.test/face.jpg",
      },
    ],
    face_matches: [{ status: "Approved" }],
    ...overrides,
  };
}

describe("Didit identity verification", () => {
  describe("verifyDiditSignature", () => {
    const body = Buffer.from('{"event_id":"evt-1","session_id":"session-1"}');
    const now = createdAt * 1000;

    it("should accept a valid HMAC over the raw body within the time window", () => {
      expect(() =>
        verifyDiditSignature(
          body,
          { signature: sign(body), timestamp: String(createdAt) },
          now,
        ),
      ).to.not.throw();
    });

    it("should accept the previous-secret signature during rotation", () => {
      expect(() =>
        verifyDiditSignature(
          body,
          {
            signature: "0".repeat(64),
            previousSignature: sign(body),
            timestamp: String(createdAt),
          },
          now,
        ),
      ).to.not.throw();
    });

    it("should reject a wrong signature", () => {
      expect(() =>
        verifyDiditSignature(
          body,
          {
            signature: sign(Buffer.from("tampered")),
            timestamp: String(createdAt),
          },
          now,
        ),
      )
        .to.throw()
        .with.property("statusCode", 401);
    });

    it("should reject a timestamp older than 300 seconds or missing", () => {
      for (const timestamp of [String(createdAt - 301), undefined, "abc"]) {
        expect(() =>
          verifyDiditSignature(body, { signature: sign(body), timestamp }, now),
        )
          .to.throw()
          .with.property("statusCode", 401);
      }
    });
  });

  describe("mapSessionStatus", () => {
    it("should map Didit statuses to KYC step statuses", () => {
      expect(mapSessionStatus("Not Started")).to.equal(
        KycStepStatus.IN_PROGRESS,
      );
      expect(mapSessionStatus("In Progress")).to.equal(
        KycStepStatus.IN_PROGRESS,
      );
      expect(mapSessionStatus("In Review")).to.equal(KycStepStatus.SUBMITTED);
      expect(mapSessionStatus("Approved")).to.equal(KycStepStatus.VERIFIED);
      expect(mapSessionStatus("Declined")).to.equal(KycStepStatus.REJECTED);
      for (const status of [
        "Resubmitted",
        "Abandoned",
        "Expired",
        "Kyc Expired",
      ]) {
        expect(mapSessionStatus(status), status).to.equal(
          KycStepStatus.ACTION_REQUIRED,
        );
      }
    });
  });

  describe("queueDiditWebhookEvent", () => {
    it("should persist with the provider event id and enqueue once", async () => {
      const insert = sinon
        .stub(DiditWebhookEventEntity, "insertData")
        .resolves({ id: "row-1" } as any);
      const enqueue = sinon.stub(queues, "enqueueDiditWebhookEvent").resolves();

      await queueDiditWebhookEvent(
        webhookEvent(DiditSessionStatus.APPROVED).payload,
      );

      expect(insert.firstCall.args[0]).to.include({
        eventId: "evt-1",
        eventType: "status.updated",
      });
      expect(enqueue.firstCall.args).to.deep.equal(["row-1"]);
    });

    it("should not enqueue a duplicate delivery", async () => {
      sinon.stub(DiditWebhookEventEntity, "insertData").resolves(null);
      const enqueue = sinon.stub(queues, "enqueueDiditWebhookEvent").resolves();

      await queueDiditWebhookEvent(
        webhookEvent(DiditSessionStatus.APPROVED).payload,
      );

      expect(enqueue.called).to.equal(false);
    });
  });

  describe("processDiditWebhookEvent", () => {
    let docRepo: FakeRepo;
    let livenessRepo: FakeRepo;
    let stepRepo: FakeRepo;
    let eventRepo: FakeRepo;
    let findEvent: SinonStub;
    let getDecision: SinonStub;
    let copy: SinonStub;
    let kycStatus: SinonStub;
    let changeStatus: SinonStub;

    beforeEach(() => {
      docRepo = fakeRepo();
      docRepo.queryBuilder.execute.resolves({ raw: [{ id: "doc-1" }] });
      livenessRepo = fakeRepo();
      livenessRepo.queryBuilder.execute.resolves({
        raw: [{ id: "liveness-1" }],
      });
      stepRepo = fakeRepo();
      eventRepo = fakeRepo();
      sinon.stub(AppDataSource, "getRepository").callsFake(
        fakeManager(
          new Map<unknown, FakeRepo>([
            [IdDocumentEntity, docRepo],
            [LivenessCheckEntity, livenessRepo],
            [KycStepEntity, stepRepo],
            [DiditWebhookEventEntity, eventRepo],
          ]),
        ).getRepository,
      );
      sinon
        .stub(KycStepEntity, "createQueryBuilder")
        .returns(stepRepo.queryBuilder as any);
      sinon
        .stub(DiditWebhookEventEntity, "createQueryBuilder")
        .returns(eventRepo.queryBuilder as any);
      kycStatus = sinon
        .stub(kyc, "getKycStatus")
        .resolves({ steps: [], isComplete: true });
      changeStatus = sinon.stub(userStatus, "changeUserStatus").resolves();
      findEvent = sinon.stub(DiditWebhookEventEntity, "findOneBy");
      getDecision = sinon
        .stub(client, "getDiditSessionDecision")
        .resolves(approvedDecision());
      copy = sinon.stub(media, "persistMedia").callsFake(async ({ key }) => ({
        url: `https://storage.googleapis.com/bucket/${key}.jpg`,
        key,
        mimeType: "image/jpeg",
        sizeBytes: 1,
      }));
    });

    function stepUpdates() {
      return stepRepo.queryBuilder.set.getCalls().map((call, i) => ({
        set: call.args[0],
        where: stepRepo.queryBuilder.where.getCall(i).args[1],
        andWhere: stepRepo.queryBuilder.andWhere.getCall(i).args[1],
      }));
    }

    it("should verify both steps, copy images to GCS and mark the event processed on Approved", async () => {
      findEvent.resolves(webhookEvent(DiditSessionStatus.APPROVED));

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      expect(getDecision.firstCall.args).to.deep.equal(["session-1"]);
      expect(
        copy
          .getCalls()
          .map((c) => c.args[0].key)
          .sort(),
      ).to.deep.equal([
        "kyc/user-1/session-1/back",
        "kyc/user-1/session-1/face",
        "kyc/user-1/session-1/front",
        "kyc/user-1/session-1/portrait",
      ]);

      const docSet = docRepo.queryBuilder.set.firstCall.args[0];
      expect(docSet).to.include({
        providerStatus: KycStepStatus.VERIFIED,
        issuingCountry: Country.NG,
        docNumber: "*****5678",
        docFrontUrl:
          "https://storage.googleapis.com/bucket/kyc/user-1/session-1/front.jpg",
      });
      expect(decryptText(docSet.docNumberToken)).to.equal("A12345678");
      expect(docSet.lastEventAt.getTime()).to.equal(createdAt * 1000);
      expect(docRepo.queryBuilder.andWhere.firstCall.args[0]).to.match(
        /last_event_at <= :eventAt/,
      );
      expect(livenessRepo.queryBuilder.set.firstCall.args[0]).to.include({
        score: 97.5,
        faceUrl:
          "https://storage.googleapis.com/bucket/kyc/user-1/session-1/face.jpg",
      });

      const updates = stepUpdates();
      expect(
        updates.map((u) => [u.where.step, u.andWhere.recordId, u.set.status]),
      ).to.deep.equal([
        [KycSteps.ID_DOCUMENT, "doc-1", KycStepStatus.VERIFIED],
        [KycSteps.LIVENESS, "liveness-1", KycStepStatus.VERIFIED],
      ]);
      expect(eventRepo.queryBuilder.execute.calledOnce).to.equal(true);
    });

    it("should set each step from its own feature: ID approved, liveness declined", async () => {
      findEvent.resolves(webhookEvent(DiditSessionStatus.DECLINED));
      getDecision.resolves(
        approvedDecision({
          status: DiditSessionStatus.DECLINED,
          liveness_checks: [
            {
              status: "Declined",
              score: 12,
              warnings: [
                {
                  risk: "LIVENESS_FACE_ATTACK",
                  short_description: "Possible spoof",
                },
              ],
            },
          ],
        }),
      );

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      const updates = stepUpdates();
      expect(updates[0].set).to.include({
        status: KycStepStatus.VERIFIED,
        rejectionReason: null,
      });
      expect(updates[1].set).to.include({
        status: KycStepStatus.REJECTED,
        rejectionReason: "Possible spoof",
      });
      expect(copy.getCalls().map((c) => c.args[0].key)).to.not.include(
        "kyc/user-1/session-1/face",
      );
    });

    it("should reject the ID step when the issuing country is not supported", async () => {
      findEvent.resolves(webhookEvent(DiditSessionStatus.APPROVED));
      const decision = approvedDecision();
      decision.id_verifications![0].issuing_state = "GHA";
      getDecision.resolves(decision);

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      expect(stepUpdates()[0].set).to.include({
        status: KycStepStatus.REJECTED,
        rejectionReason: UNSUPPORTED_COUNTRY_REASON,
      });
      expect(copy.getCalls().map((c) => c.args[0].key)).to.not.include(
        "kyc/user-1/session-1/front",
      );
    });

    for (const missing of [
      "id_verifications",
      "liveness_checks",
      "face_matches",
    ] as const) {
      it(`should throw and write nothing when the decision has no ${missing}`, async () => {
        findEvent.resolves(webhookEvent(DiditSessionStatus.APPROVED));
        getDecision.resolves(approvedDecision({ [missing]: [] }));

        const error = await processDiditWebhookEvent({
          webhookEventId: "evt-row-1",
        }).catch((e) => e);

        expect(error).to.have.property("name", "IntegrationError");
        expect(docRepo.queryBuilder.execute.called).to.equal(false);
        expect(livenessRepo.queryBuilder.execute.called).to.equal(false);
        expect(stepRepo.queryBuilder.execute.called).to.equal(false);
        expect(eventRepo.queryBuilder.execute.called).to.equal(false);
      });
    }

    it("should map undecided session statuses to both steps without fetching a decision", async () => {
      findEvent.resolves(webhookEvent(DiditSessionStatus.EXPIRED));

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      expect(getDecision.called).to.equal(false);
      expect(copy.called).to.equal(false);
      expect(stepUpdates().map((u) => u.set.status)).to.deep.equal([
        KycStepStatus.ACTION_REQUIRED,
        KycStepStatus.ACTION_REQUIRED,
      ]);
      expect(stepUpdates()[0].set).to.not.have.property("submittedAt");
    });

    it("should skip step updates for a stale or unknown session but still mark the event processed", async () => {
      findEvent.resolves(webhookEvent(DiditSessionStatus.IN_PROGRESS));
      docRepo.queryBuilder.execute.resolves({ raw: [] });
      livenessRepo.queryBuilder.execute.resolves({ raw: [] });

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      expect(stepRepo.queryBuilder.execute.called).to.equal(false);
      expect(eventRepo.queryBuilder.execute.calledOnce).to.equal(true);
    });

    it("should activate the user after the steps are saved and before the event is marked processed", async () => {
      findEvent.resolves(webhookEvent(DiditSessionStatus.APPROVED));

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      expect(changeStatus.firstCall.args).to.deep.equal([
        { userId: "user-1", newStatus: UserStatus.ACTIVE },
      ]);
      expect(kycStatus.calledAfter(stepRepo.queryBuilder.execute)).to.equal(
        true,
      );
      expect(
        changeStatus.calledBefore(eventRepo.queryBuilder.execute),
      ).to.equal(true);
    });

    it("should not activate the user while other KYC steps are missing", async () => {
      findEvent.resolves(webhookEvent(DiditSessionStatus.APPROVED));
      kycStatus.resolves({ steps: [], isComplete: false });

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      expect(changeStatus.called).to.equal(false);
      expect(eventRepo.queryBuilder.execute.calledOnce).to.equal(true);
    });

    it("should not activate the user when the session is not approved", async () => {
      findEvent.resolves(webhookEvent(DiditSessionStatus.DECLINED));

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      expect(changeStatus.called).to.equal(false);
    });

    it("should still mark the event processed when activation fails", async () => {
      findEvent.resolves(webhookEvent(DiditSessionStatus.APPROVED));
      changeStatus.rejects(new Error("db down"));

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      expect(changeStatus.calledOnce).to.equal(true);
      expect(eventRepo.queryBuilder.execute.calledOnce).to.equal(true);
    });

    it("should still mark the event processed when the KYC status cannot be read", async () => {
      findEvent.resolves(webhookEvent(DiditSessionStatus.APPROVED));
      kycStatus.rejects(new Error("db down"));

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      expect(changeStatus.called).to.equal(false);
      expect(eventRepo.queryBuilder.execute.calledOnce).to.equal(true);
    });

    it("should do nothing for an already processed event", async () => {
      findEvent.resolves({
        ...webhookEvent(DiditSessionStatus.APPROVED),
        processedAt: new Date(),
      });

      await processDiditWebhookEvent({ webhookEventId: "evt-row-1" });

      expect(getDecision.called).to.equal(false);
      expect(docRepo.queryBuilder.execute.called).to.equal(false);
    });
  });
});
