import { Queue } from "bullmq";
import { redisClient as connection } from "configs/redis";

export const deliveryQueue = new Queue("Delivery", { connection });

const retryOptions = {
  attempts: 5,
  backoff: { type: "exponential", delay: 2000 },
  removeOnComplete: true,
  removeOnFail: 1000,
};

export const DeliveryJob = {
  DISPATCH_OFFER: "dispatchOffer",
  OFFER_EXPIRED: "offerExpired",
  DELIVERY_COMPLETED: "deliveryCompleted",
  RELAY_OUTBOX: "relayOutbox",
  SWEEP_DISPATCH: "sweepDispatch",
} as const;


/**
 * Queues a delivery dispatch offer.
 * - deliveryId: ID of the delivery to dispatch.
 * - jobId: Queue job ID.
 * - delayMs: Optional delay before the job runs, in milliseconds.
 * - expectedCycle: Optional dispatch cycle; stale jobs are skipped if the cycle has changed.
 * - afterOfferId: Optional declined offer ID to continue dispatching from.
 */
export async function enqueueDispatchOffer({
  deliveryId,
  jobId,
  delayMs,
  expectedCycle,
  afterOfferId,
}: {
  deliveryId: string;
  jobId: string;
  delayMs?: number;
  expectedCycle?: number;
  afterOfferId?: string;
}) {
  await deliveryQueue.add(
    DeliveryJob.DISPATCH_OFFER,
    { deliveryId, expectedCycle, afterOfferId },
    { ...retryOptions, jobId, delay: delayMs },
  );
}

export async function enqueueOfferExpiry(offerId: string, delayMs: number) {
  await deliveryQueue.add(
    DeliveryJob.OFFER_EXPIRED,
    { offerId },
    { ...retryOptions, jobId: `expire-${offerId}`, delay: delayMs },
  );
}

export async function enqueueDeliveryCompleted({
  deliveryId,
  jobId,
}: {
  deliveryId: string;
  jobId: string;
}) {
  await deliveryQueue.add(
    DeliveryJob.DELIVERY_COMPLETED,
    { deliveryId },
    { ...retryOptions, jobId },
  );
}

export async function scheduleOutboxRelay() {
  await deliveryQueue.add(
    DeliveryJob.RELAY_OUTBOX,
    {},
    {
      jobId: DeliveryJob.RELAY_OUTBOX,
      repeat: { every: 10_000 },
      removeOnComplete: true,
      removeOnFail: 1000,
    },
  );
}

export async function scheduleDispatchSweep() {
  await deliveryQueue.add(
    DeliveryJob.SWEEP_DISPATCH,
    {},
    {
      jobId: DeliveryJob.SWEEP_DISPATCH,
      repeat: { every: 30 * 1000 },
      removeOnComplete: true,
      removeOnFail: 1000,
    },
  );
}
