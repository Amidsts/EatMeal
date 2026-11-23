import { OrderEntity } from "models/orders/order.entity";
import { OrderStatus } from "models/orders/order.types";
import { DeliveryEntity } from "models/delivery/delivery.entity";
import { finishOrderPayment, releaseOrderPayment } from "controllers/orders";
import {
  getOrderPendingFund,
  hasLedgerEnteries,
  refundOrderPendingFund,
  resolveOrderPendingFundToPayees,
} from "controllers/orders/orderPendingFund";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "SWEEP_ORDER_PAYMENTS");

const STUCK_ORDER_PAYMENT_MINUTES = 10;

/**
 * Recovers order money flows a crash left half-done:
 * - PAYING (stale): pending fund posted -> finish payment; else release to PENDING
 * - CANCELLED with a pending fund -> refund the customer
 * - DELIVERED with a pending fund -> pay cook and rider
 */
export async function sweepOrderPayments(): Promise<void> {
  const paying = await OrderEntity.getStuckPaying(STUCK_ORDER_PAYMENT_MINUTES);
  for (const order of paying) {
    try {
      const pendingFund = await getOrderPendingFund(order.id);
      if (pendingFund && (await hasLedgerEnteries(order, pendingFund))) {
        await finishOrderPayment(order);
        logger.info("sweeper finished stuck order payment", {
          orderId: order.id,
        });
      } else {
        await releaseOrderPayment(order.id);
        logger.info("sweeper released stuck order payment", {
          orderId: order.id,
        });
      }
    } catch (error: any) {
      logger.error("failed to recover stuck order payment", {
        orderId: order.id,
        error: error?.message,
      });
    }
  }

  const unsettled = await OrderEntity.getWithPendingFund([
    OrderStatus.CANCELLED,
    OrderStatus.DELIVERED,
  ]);
  for (const order of unsettled) {
    try {
      if (order.status === OrderStatus.CANCELLED) {
        await refundOrderPendingFund(order);
      } else {
        const delivery = await DeliveryEntity.findOneBy({ orderId: order.id });
        await resolveOrderPendingFundToPayees(order, delivery!.assignedRiderId!);
      }
      logger.info("sweeper settled order pending fund", {
        orderId: order.id,
        status: order.status,
      });
    } catch (error: any) {
      logger.error("failed to settle order pending fund", {
        orderId: order.id,
        error: error?.message,
      });
    }
  }
}
