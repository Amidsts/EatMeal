import { DeliveryEntity } from "models/delivery/delivery.entity";
import { DeliveryOfferEntity } from "models/deliveryOffer/delivery_offer.entity";
import { expireOffer } from "controllers/delivery";
import { dispatchNextOffer } from "controllers/delivery/dispatchCandidate";
import { getNumberFlag } from "controllers/featureFlag";
import { FlagKeys } from "controllers/featureFlag/flagKeys";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "SWEEP_DISPATCH");

export async function sweepDispatch(): Promise<void> {
  const staleOfferGraceSeconds = await getNumberFlag(
    FlagKeys.STALE_OFFER_GRACE_SECONDS,
    30,
  );
  const staleOffers = await DeliveryOfferEntity.getStalePendingOffers(
    staleOfferGraceSeconds,
  );
  for (const offer of staleOffers) {
    logger.warn("expiring stale offer from sweep", {
      offerId: offer.id,
      deliveryId: offer.deliveryId,
    });
    await expireOffer(offer.id).catch((error) =>
      logger.error("sweep failed to expire offer", {
        offerId: offer.id,
        error: error.message,
      }),
    );
  }

  const dispatchBackoffMs = await getNumberFlag(
    FlagKeys.DISPATCH_BACKOFF_MS,
    60 * 1000,
  );
  const stalled = await DeliveryEntity.getStalledOfferingDeliveries(
    dispatchBackoffMs / 1000 + 30,
  );
  for (const delivery of stalled) {
    logger.warn("re-dispatching stalled delivery from sweep", {
      deliveryId: delivery.id,
      dispatchCycle: delivery.dispatchCycle,
    });
    await dispatchNextOffer(delivery.id, delivery.dispatchCycle).catch(
      (error) =>
        logger.error("sweep failed to re-dispatch delivery", {
          deliveryId: delivery.id,
          error: error.message,
        }),
    );
  }
}
