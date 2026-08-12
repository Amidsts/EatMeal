export enum OrderStatus {
  PENDING = "PENDING", // default status when the order is created, before a payment attempt is made
  AWAITING_PAYMENT = "AWAITING_PAYMENT", // a payment attempt has been sent to the provider, awaiting outcome
  PAID = "PAID", // payment confirmed, set by the payment webhook handler
  PROCESSING = "PROCESSING", // the cook is preparing the order
  COMMUTING = "COMMUTING", // order is out for delivery
  DELIVERED = "DELIVERED", // order has been delivered
  CANCELLED = "CANCELLED", // order was cancelled before payment
  EXPIRED = "EXPIRED"
}
