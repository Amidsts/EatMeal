export const errors = {
  SESSION_EXPIRED: "Session expired. Please login again",
  INVALID_TOKEN: "invalid token",
  ACCOUNT_SUSPENDED: "Your account is suspended. You can only view your data",
  ACCOUNT_DEACTIVATED: "Your account has been deactivated",
  NOT_A_COOK: (name: string) => `${name} is not a cook`,
  NOT_A_CUSTOMER: (name: string) => `${name} is not a customer`,
  ORDER_NOT_FOUND: "Order not found",
  ONLY_CUSTOMERS_CAN_PAY_FOR_ORDER: "Only customers can pay for an order",
  ORDER_NOT_AWAITING_PAYMENT: "Order is not awaiting payment",
  ORDER_PAYMENT_WINDOW_EXPIRED: "Order has expired",
  CART_UPDATE_IN_PROGRESS: "Your cart is being updated, please try again",
  CANNOT_ORDER_OWN_MEAL: (mealName: string) =>
    `You cannot add your own meal (${mealName}) to your cart`,
  CANNOT_ADD_MEAL_TO_CART: (mealId: string) =>
    `Meal ${mealId} could not be added to your cart: meal not found or invalid quantity`,
  INSUFFICIENT_WALLET_BALANCE: "Insufficient wallet balance",
  WALLET_PAYMENT_LOCK_HELD: (walletId: string) =>
    `wallet payment lock held for wallet ${walletId}`,
  WALLET_NOT_FOUND: (walletId: string) => `Wallet not found: ${walletId}`,
  INVALID_ORDER_AMOUNT: "Order amount is invalid",
  ORDER_STATUS_NOT_ALLOWED: (action: string) =>
    `Order status does not allow this action: ${action}`,
  ORDER_ALREADY_IN_PROGRESS:
    "This order has already been picked-up/offered and cannot be cancelled",
  ORDER_CANCEL_IN_PROGRESS: "This order is already being cancelled",
  ORDER_CREATE_IN_PROGRESS: "Your order is already being placed",
  DELIVERY_NOT_FOUND: "Delivery not found",
  DELIVERY_ILLEGAL_TRANSITION: (status: string) =>
    `This action is not allowed while the delivery is ${status}`,
  DELIVERY_ESCROW_MISMATCH:
    "Delivery cannot be completed right now, please contact support",
  OFFER_NOT_FOUND: "Offer not found",
  OFFER_EXPIRED: "This offer has expired",
  // OFFER_ALREADY_RESOLVED: "This offer has already been resolved",
  OFFER_ALREADY_TAKEN: "This delivery has already been taken by another rider",
  OFFER_DECLINED: "This offer was previously declined",
  RIDER_BUSY: "You already have an active delivery",
  COOK_EARNING_WALLET_REQUIRED:
    "Please create your wallet before marking orders as ready",
  RIDER_EARNING_WALLET_REQUIRED:
    "Please create your wallet before going online",
  EARNING_WALLET_MISSING:
    "Delivery cannot be completed right now, please contact support",
  ORDER_NOT_OWNED_BY_COOK: "This order does not belong to this cook",
  UNABLE_TO_ACCEPT_OFFER: "unable to accept delivery offer",
  UNABLE_TO_UPDATE_DELIVERY_OFFERING: (reason: string) =>
    `delivery ${reason} not allowed`,
  WITHDRAWAL_BELOW_MINIMUM: (min: number) =>
    `Withdrawal amount must be at least ${min}`,
  WITHDRAWAL_IN_PROGRESS: "A withdrawal is already in progress",
  WITHDRAWAL_DAILY_LIMIT_EXCEEDED: "Daily withdrawal limit exceeded",
  IDEMPOTENCY_KEY_REUSED: "Idempotency-Key already used for another request",
  IDEMPOTENCY_KEY_REQUIRED: "Idempotency-Key header is required",
  PAYOUT_ACCOUNT_MISSING: "Please set up a payout bank account first",
  WALLET_FUNDING_NOT_FOUND: "Wallet funding not found",
  WALLET_FUNDING_NOT_AWAITING_APPROVAL:
    "Wallet funding is not awaiting approval",
  WALLET_FUNDING_IN_PROGRESS: "This wallet funding is already being processed",
  WALLET_OPS_NOT_ALLOWED: "admin not allowed to manage wallet fundings",
  NUBAN_NOT_FOUND: "Please claim your NUBAN before funding your wallet",
  NUBAN_CLAIM_IN_PROGRESS: "Your NUBAN is already being created",
  ORDER_PAYMENT_IN_PROGRESS: "This order is already being paid",
  ORDER_PENDING_FUND_MISSING: (orderId: string) =>
    `order ${orderId} has no pending fund`,
  CONFIG_NOT_ALLOWED: "admin not allowed to manage config",
  CONFIG_KEY_UNKNOWN: (key: string) => `Config key "${key}" not found`,
  CONFIG_VALUE_INVALID: (key: string, valueType: string) =>
    `Value for "${key}" must be a valid ${valueType}`,
  CONFIG_VALUE_WRONG_TYPE: (key: string, expected: string) =>
    `Config "${key}" is not a ${expected}`,
  CONFIG_VALUE_OUT_OF_BOUNDS: (key: string) =>
    `Value for "${key}" is outside its allowed bounds`,
  CONFIG_WHITELIST_INVALID: (key: string) =>
    `Value for "${key}" must be a non-empty list of admin user IDs`,
  CONFIG_CANNOT_REMOVE_SELF: "You cannot remove yourself from the config admin whitelist",
  TOO_MANY_REQUESTS: "Too many requests, please try again later",
  ACCOUNT_EXISTS: "An account with this credential already exists, please sign in",
  ACCOUNT_NOT_FOUND: "Account does not exist",
  OTP_INVALID: "Invalid OTP",
  OTP_ALREADY_SENT: (seconds: number) =>
    `A code has already been sent, please wait ${seconds} seconds before requesting a new one`,
  BANK_ACCOUNT_NOT_RESOLVED: "Bank account could not be verified",
  BANK_ACCOUNT_NOT_FOUND: "No payout bank account found",
  INVALID_CREDENTIAL: "invalid login credential, try again"
};
