import { Queue } from "bullmq";
import { redisClient as connection } from "configs/redis";

export const paystackQueue = new Queue("PaystackWebhookEvents", {
  connection,
});

export async function enqueuePaystackWebhookEvent(webhookEventId: string) {
  await paystackQueue.add(
    "webhookEvent",
    { webhookEventId },
    {
      removeOnComplete: true,
      removeOnFail: 1000, //keep up to the 1000 most recent failed to process jobs,
    },
  );
}

const MONEY_SWEEP_INTERVAL_MS = 5 * 60 * 1000;

/** Repeatable sweepers for stuck wallet fundings and disbursements. */
export async function scheduleMoneySweeps() {
  for (const name of ["sweepWalletFundings", "sweepDisbursements"]) {
    await paystackQueue.add(
      name,
      {},
      {
        jobId: name,
        repeat: { every: MONEY_SWEEP_INTERVAL_MS },
        removeOnComplete: true,
        removeOnFail: 1000,
      },
    );
  }
}
