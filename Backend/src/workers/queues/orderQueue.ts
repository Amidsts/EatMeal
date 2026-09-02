import { Queue } from "bullmq";
import { redisClient as connection } from "configs/redis";

export const orderQueue = new Queue("OrderExpiry", { connection });

/** Repeatable job, runs every 15 minutes to expire PENDING orders past their deadline. */
export async function scheduleOrderExpirySweep() {
  await orderQueue.add(
    "expireOrders",
    {},
    {
      jobId: "expireOrders",
      repeat: { every: 15 * 60 * 1000 },
      removeOnComplete: true,
      removeOnFail: 1000,
    },
  );
}
