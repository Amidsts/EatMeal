export const errors = {
  NOT_A_COOK: (name: string) => `${name} is not a cook`,
  NOT_A_CUSTOMER: (name: string) => `${name} is not a customer`,
  ORDER_NOT_FOUND: "Order not found",
  ONLY_PENDING_CAN_BE_CANCELLED: "Only pending orders can be cancelled",
  ONLY_CUSTOMERS_CAN_PAY_FOR_ORDER: "Only customers can pay for an order",
  ORDER_NOT_AWAITING_PAYMENT: "Order is not awaiting payment",
  ORDER_PAYMENT_WINDOW_EXPIRED: "Order has expired",
  INSUFFICIENT_WALLET_BALANCE: "Insufficient wallet balance",
  WALLET_PAYMENT_LOCK_HELD: (walletId: string) =>
    `wallet payment lock held for wallet ${walletId}`,
  WALLET_NOT_FOUND: (walletId: string) => `Wallet not found: ${walletId}`,
};
