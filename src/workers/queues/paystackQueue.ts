import { Queue } from "bullmq";
import { redisClient as connection } from "configs/redis";

export const paystackQueue = new Queue("PaystackWebhookEvents", {
  connection,
});

export async function enqueuePaystackWebhookEvent(webhookEventId: string) {
  await paystackQueue.add(
    "paystackWebhookEvent",
    { webhookEventId },
    {
      removeOnComplete: true,
      removeOnFail: 1000, //keep up to the 1000 most recent failed to process jobs,
    },
  );
}
