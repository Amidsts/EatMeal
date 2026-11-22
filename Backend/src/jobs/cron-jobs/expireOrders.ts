import { OrderEntity } from "models/orders/order.entity";
import { OrderStatus } from "models/orders/order.types";
import { expirePendingOrder } from "controllers/orders";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "EXPIRE_ORDERS");

export async function expireOrders(): Promise<void> {
  let orders = await OrderEntity.getStuckPending();
  logger.info("expiring stuck orders", { count: orders.length });

  while (orders.length) {
    for (const order of orders) {
      const expired = await expirePendingOrder(order, OrderStatus.EXPIRED);
      if (!expired) {
        logger.info("order left PENDING before expiry, skipped", {
          orderId: order.id,
        });
      }
    }

    orders = await OrderEntity.getStuckPending();
  }
}
