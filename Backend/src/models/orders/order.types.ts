export enum OrderStatus {
  PENDING = "PENDING", //default status when order is created
  PAID = "PAID", //after successful payment, updated in the webhook handler for the payment gateway
  PROCESSING = "PROCESSING", //when the order is being prepared
  SHIPPED = "SHIPPED", //when the order has been shipped
  DELIVERED = "DELIVERED", //when the order has been delivered
  CANCELLED = "CANCELLED", //when the order has been cancelled
  REFUNDED = "REFUNDED", //when the order has been refunded
  FAILED = "FAILED", // For payment failures when sending request to the payment gateway
  PENDING_PAYMENT = "PENDING_PAYMENT", //status when payment request is just sent to the payment gateway, but we haven't received a webhook event yet.
}