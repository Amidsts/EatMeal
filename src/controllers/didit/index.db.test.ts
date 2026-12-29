import { expect } from "chai";
import sinon, { SinonStub } from "sinon";
import { DiditWebhookEventEntity } from "models/diditWebhookEvent/didit_webhook_event.entity";
import * as queues from "workers/queues/diditQueue";
import { processStaleDiditWebhookEvents, queueDiditWebhookEvent } from "./index";
import { DiditSessionStatus, DiditWebhookPayload } from "./types_didit";

const payload = {
  event_id: "evt-1",
  webhook_type: "status.updated",
  created_at: 1_800_000_000,
  session_id: "session-1",
  status: DiditSessionStatus.APPROVED,
  vendor_data: "user-1",
} as DiditWebhookPayload;

describe("didit webhook events are stored in didit_webhook_events", () => {
  let enqueue: SinonStub;

  beforeEach(() => {
    enqueue = sinon.stub(queues, "enqueueDiditWebhookEvent").resolves();
  });

  afterEach(() => sinon.restore());

  it("should store and enqueue concurrent deliveries of one event once", async () => {
    await Promise.all([
      queueDiditWebhookEvent(payload),
      queueDiditWebhookEvent(payload),
    ]);

    const events = await DiditWebhookEventEntity.find();
    expect(events).to.have.length(1);
    expect(events[0]).to.deep.include({
      eventId: "evt-1",
      eventType: "status.updated",
      payload,
      processedAt: null,
    });
    expect(enqueue.args).to.deep.equal([[events[0].id]]);
  });

  it("should re-enqueue an old unprocessed event after its enqueue failed", async () => {
    enqueue.onFirstCall().rejects(new Error("redis down"));
    await expect(queueDiditWebhookEvent(payload)).to.be.rejectedWith(
      "redis down",
    );
    const [event] = await DiditWebhookEventEntity.find();

    await processStaleDiditWebhookEvents();
    expect(enqueue.callCount).to.equal(1);

    await DiditWebhookEventEntity.update(
      { id: event.id },
      { createdAt: new Date(Date.now() - 10 * 60_000) },
    );
    await processStaleDiditWebhookEvents();
    expect(enqueue.secondCall.args).to.deep.equal([event.id]);

    await DiditWebhookEventEntity.update(
      { id: event.id },
      { processedAt: new Date() },
    );
    await processStaleDiditWebhookEvents();
    expect(enqueue.callCount).to.equal(2);
  });
});
