import { RouteError } from "configs/errors";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { WalletType } from "models/wallet/wallet.types";
import { OutboxEntity } from "models/outbox/outbox.entity";
import { OutboxEventType, OutboxStatus } from "models/outbox/outbox.types";
import { enqueueDeliveryCompleted, enqueueDispatchOffer } from "workers/queues";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { Currency } from "utils/types";

const logger = createLogger(ModuleType.Util, "DELIVERY");

export async function publishOutboxEvent(event: OutboxEntity): Promise<void> {
  const deliveryId = event.payload.deliveryId as string;
  try {
    switch (event.eventType) {
      case OutboxEventType.DELIVERY_READY_FOR_DISPATCH:
        await enqueueDispatchOffer({
          deliveryId,
          jobId: event.id,
          expectedCycle: 0,
        });
        break;
      case OutboxEventType.DELIVERY_COMPLETED:
        await enqueueDeliveryCompleted({ deliveryId, jobId: event.id });
        break;
    }
  } catch (error: any) {
    logger.error("failed to publish outbox event, relay will retry", {
      outboxId: event.id,
      eventType: event.eventType,
      error: error.message,
    });

    OutboxEntity.update(
      { id: event.id, status: OutboxStatus.PUBLISHED },
      { status: OutboxStatus.PENDING },
    ).catch((e) => logger.error("failed to update outbox to pending"));
  }
}

export async function ensureEarningWalletExists(
  userId: string,
  type: WalletType.COOK | WalletType.RIDER,
  currency?: Currency,
): Promise<void> {
  // wallet == account_balances row, created by createNuban (TEA-61 cutover)
  const accountBalance = await AccountBalanceEntity.findOneBy({
    userId,
    currency: currency ?? Currency.NGN,
  });
  if (!accountBalance) {
    throw new RouteError(
      {
        message:
          type === WalletType.COOK
            ? errors.COOK_EARNING_WALLET_REQUIRED
            : errors.RIDER_EARNING_WALLET_REQUIRED,
      },
      400,
    );
  }
}
