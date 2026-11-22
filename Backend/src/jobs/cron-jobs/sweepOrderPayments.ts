import { OrderEntity } from "models/orders/order.entity";
import { OrderStatus } from "models/orders/order.types";
import { DeliveryEntity } from "models/delivery/delivery.entity";
import {
  finishOrderPayment,
  getOrCreatePendingPayment,
  releaseOrderPayment,
} from "controllers/orders";
import {
  getOrderHold,
  isHoldPosted,
  refundOrderHold,
  resolveOrderHoldToPayees,
} from "controllers/orders/orderHold";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "SWEEP_ORDER_PAYMENTS");

const STUCK_ORDER_PAYMENT_MINUTES = 10;

/**
 * Recovers order money flows a crash left half-done:
 * - PAYING (stale): hold posted -> finish payment; else release to PENDING
 * - CANCELLED with a pending hold -> refund the customer
 * - DELIVERED with a pending hold -> pay cook and rider
 */
export async function sweepOrderPayments(): Promise<void> {
  const paying = await OrderEntity.getStuckPaying(STUCK_ORDER_PAYMENT_MINUTES);
  for (const order of paying) {
    try {
      const hold = await getOrderHold(order.id);
      const payment = await getOrCreatePendingPayment(order);
      if (hold && (await isHoldPosted(order, hold))) {
        await finishOrderPayment(order, payment);
        logger.info("sweeper finished stuck order payment", {
          orderId: order.id,
        });
      } else {
        await releaseOrderPayment(order.id, payment.id, "sweeper: no hold");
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

  const unsettled = await OrderEntity.getWithPendingHold([
    OrderStatus.CANCELLED,
    OrderStatus.DELIVERED,
  ]);
  for (const order of unsettled) {
    try {
      if (order.status === OrderStatus.CANCELLED) {
        await refundOrderHold(order);
      } else {
        const delivery = await DeliveryEntity.findOneBy({ orderId: order.id });
        await resolveOrderHoldToPayees(order, delivery!.assignedRiderId!);
      }
      logger.info("sweeper settled order hold", {
        orderId: order.id,
        status: order.status,
      });
    } catch (error: any) {
      logger.error("failed to settle order hold", {
        orderId: order.id,
        error: error?.message,
      });
    }
  }
}
