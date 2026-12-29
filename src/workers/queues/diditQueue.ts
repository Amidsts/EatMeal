import { Queue } from "bullmq";
import { redisClient as connection } from "configs/redis";

export const diditQueue = new Queue("DiditWebhookEvents", {
  connection,
});

export async function enqueueDiditWebhookEvent(webhookEventId: string) {
  await diditQueue.add(
    "didItWebhookEvent",
    { webhookEventId },
    {
      attempts: 5,
      backoff: { type: "exponential", delay: 30000 },
      removeOnComplete: true,
      removeOnFail: 1000,
    },
  );
}
