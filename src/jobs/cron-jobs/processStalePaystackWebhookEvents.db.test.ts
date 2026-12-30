import { expect } from "chai";
import sinon, { SinonStub } from "sinon";
import * as config from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { PaystackWebhookEventEntity } from "models/paystackWebhookEvent/paystack_webhook_event.entity";
import * as queues from "workers/queues/paystackQueue";
import { scheduledJobs } from "./index";
import { processStalePaystackWebhookEvents } from "./processStalePaystackWebhookEvents";

describe("processStalePaystackWebhookEvents()", () => {
  let enqueue: SinonStub;
  let numberConfig: SinonStub;

  beforeEach(() => {
    enqueue = sinon.stub(queues, "enqueuePaystackWebhookEvent").resolves();
    numberConfig = sinon
      .stub(config, "getNumberConfig")
      .callsFake(async (_key, defaultValue = 0) => defaultValue);
  });

  afterEach(() => sinon.restore());

  async function makeEvent(
    eventId: string,
    ageMinutes: number,
    processedAt?: Date,
  ): Promise<string> {
    const { id } = await PaystackWebhookEventEntity.save({
      eventId,
      eventType: "charge.success",
      payload: {},
      processedAt,
      createdAt: new Date(Date.now() - ageMinutes * 60_000),
    });
    return id;
  }

  it("should requeue only unprocessed events older than 2 hours, latest first", async () => {
    const oldest = await makeEvent("1", 300);
    const latest = await makeEvent("2", 121);
    const middle = await makeEvent("3", 200);
    await makeEvent("4", 119);
    await makeEvent("5", 300, new Date());

    await processStalePaystackWebhookEvents();

    expect(enqueue.args).to.deep.equal([[latest], [middle], [oldest]]);
  });

  it("should not requeue events older than 7 days", async () => {
    const sevenDays = 7 * 24 * 60;
    const withinLimit = await makeEvent("1", sevenDays - 1);
    await makeEvent("2", sevenDays + 1);

    await processStalePaystackWebhookEvents();

    expect(enqueue.args).to.deep.equal([[withinLimit]]);
  });

  it("should use the configured stale and max age limits", async () => {
    numberConfig
      .withArgs(ConfigKeys.PAYSTACK_WEBHOOK_STALE_MINUTES)
      .resolves(30);
    numberConfig.withArgs(ConfigKeys.PAYSTACK_WEBHOOK_MAX_AGE_DAYS).resolves(1);
    const withinLimits = await makeEvent("1", 31);
    await makeEvent("2", 29);
    await makeEvent("3", 24 * 60 + 1);

    await processStalePaystackWebhookEvents();

    expect(enqueue.args).to.deep.equal([[withinLimits]]);
  });

  it("should requeue on the next run when the queue was down", async () => {
    const id = await makeEvent("1", 121);
    enqueue.onFirstCall().rejects(new Error("redis down"));

    await expect(processStalePaystackWebhookEvents()).to.be.rejectedWith(
      "redis down",
    );
    await processStalePaystackWebhookEvents();

    expect(enqueue.args).to.deep.equal([[id], [id]]);
  });

  it("should be scheduled every hour", () => {
    expect(
      scheduledJobs.find(({ job }) => job === processStalePaystackWebhookEvents)
        ?.schedule,
    ).to.equal("0 * * * *");
  });
});
