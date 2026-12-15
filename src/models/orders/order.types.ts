export enum OrderStatus {
  PENDING = "PENDING", // default status when the order is created, before a payment attempt is made
  PAYING = "PAYING", // claimed by payOrder; customer pending fund being posted. Expiry skips it.
  PAID = "PAID", // payment confirmed, set by the payment webhook handler
  PREPARING = "PREPARING", // the cook is preparing the order/meal
  AWAITING_PICKUP = "AWAITING_PICKUP", // order is marked ready
  COMMUTING = "COMMUTING", // order is out for delivery
  DELIVERED = "DELIVERED", // order has been delivered
  CANCELLED = "CANCELLED", // order was cancelled before payment
  EXPIRED = "EXPIRED",
}

export const CANCELLABLE_ORDER_STATUSES = [
  OrderStatus.PAID,
  OrderStatus.PREPARING,
];
export enum DeliveryOption {
  DELIVERY = "delivery",
}
