export enum OrderStatus {
  PENDING = "PENDING", // default status when the order is created, before a payment attempt is made
  PAID = "PAID", // payment confirmed, set by the payment webhook handler
  PREPARING = "PREPARING", // the cook is preparing the order/meal
  AWAITING_PICKUP = "AWAITING_PICKUP",
  COMMUTING = "COMMUTING", // order is out for delivery
  DELIVERED = "DELIVERED", // order has been delivered
  CANCELLED = "CANCELLED", // order was cancelled before payment
  EXPIRED = "EXPIRED"
}
