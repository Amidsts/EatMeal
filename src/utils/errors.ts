export const errors = {
  INVALID_TOKEN: "invalid token",
  ACCOUNT_SUSPENDED: "Your account is suspended. You can only view your data",
  NOT_A_COOK: (name: string) => `${name} is not a cook`,
  NOT_A_CUSTOMER: (name: string) => `${name} is not a customer`,
  ORDER_NOT_FOUND: "Order not found",
  ONLY_CUSTOMERS_CAN_PAY_FOR_ORDER: "Only customers can pay for an order",
  ORDER_NOT_AWAITING_PAYMENT: "Order is not awaiting payment",
  ORDER_PAYMENT_WINDOW_EXPIRED: "Order has expired",
  CART_UPDATE_IN_PROGRESS: "Your cart is being updated, please try again",
  //   CANNOT_ORDER_OWN_MEAL: (mealName: string) =>
  //     `You cannot add your own meal (${mealName}) to your cart`,
  //   CANNOT_ADD_MEAL_TO_CART: (mealId: string) =>
  //     `Meal ${mealId} could not be added to your cart: meal not found or invalid quantity`,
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
  ORDER_NOT_OWNED_BY_COOK: "This order does not belong to this cook",
  UNABLE_TO_ACCEPT_OFFER: "unable to accept delivery offer",
  UNABLE_TO_UPDATE_DELIVERY_OFFERING: (reason: string) =>
    `delivery ${reason} not allowed`,
  PAYOUT_BELOW_MINIMUM: (min: number) =>
    `payout amount must be at least ${min}`,
  PAYOUT_IN_PROGRESS: "A payout is already in progress",
  PAYOUT_DAILY_LIMIT_EXCEEDED: "Daily payout limit exceeded",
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
  CONFIG_CANNOT_REMOVE_SELF:
    "You cannot remove yourself from the config admin whitelist",
  TOO_MANY_REQUESTS: "Too many requests, please try again later",
  ACCOUNT_NOT_FOUND: "Account does not exist",
  BANK_ACCOUNT_NOT_RESOLVED: "Bank account could not be verified",
  BANK_ACCOUNT_NOT_FOUND: "No payout bank account found",
  EMAIL_REQUIRED: "email is required",

  ACCOUNT_EXISTS: {
    message: "An account already exists, please sign in",
    code: "4001",
  },
  AUTH_PHONE_TAKEN: {
    message: "This phone number is already taken",
    code: "4002",
  },
  OTP_INVALID: {
    message: "Invalid code",
    code: "4003",
  },
  OTP_EXPIRED: {
    message: "This code has expired, please request a new one",
    code: "4004",
  },
  OTP_SEND_FAILED: {
    message: "We could not send your code, please try again",
    code: "4007",
  },
  SESSION_EXPIRED: {
    message: "Session expired. Please login again",
    code: "4008",
  },
  AUTH_LOGIN_IN_PROGRESS: "A login is already in progress, please try again",
  AUTH_ACCOUNT_DEACTIVATED: {
    message: "Your account has been deactivated",
    code: "4011",
  },
  ACCOUNT_NOT_ACTIVE: {
    message: "Your account is not active yet",
    code: "4012",
  },
  ACCOUNT_STATUS_TRANSITION_NOT_ALLOWED: (from: string, to: string) =>
    `Account status transition not allowed`,
  ONBOARDING_ROLE_ALREADY_SET: {
    message: "You have already chosen a role",
    code: "4013",
  },
  ONBOARDING_ROLE_NOT_ALLOWED: {
    message: "This role cannot be chosen",
    code: "4014",
  },
  ONBOARDING_EMAIL_NOT_VERIFIED: "Please verify your email first",
  ONBOARDING_ROLE_SELECTION_IN_PROGRESS: "Your role is already being set",
  ONBOARDING_PROFILE_INCOMPLETE: {
    message: "Please complete your profile first",
    code: "4015",
  },
  ONBOARDING_PROFILE_LOCKED: (reason: string) => ({
    message: `This change is not allowed while you have ${reason}`,
    code: "4016",
  }),
  ADDRESS_NOT_SUPPORTED: {
    message: "This address is out of scope",
    code: "4017",
  },
  ADDRESS_NOT_FOUND: {
    message: "Address not found",
    code: "4018",
  },
  ADDRESS_ALREADY_VERIFIED: (role: string) => ({
    message: `Address already verified for ${role.toLowerCase()}`,
    code: "4030",
  }),
  KYC_UPLOAD_INVALID: {
    message:
      "We could not use this file, please upload a JPEG, PNG, WEBP or PDF",
    code: "4025",
  },
  KYC_NOT_REQUIRED: {
    message: "Operation not supported for your account",
    code: "4026",
  },
  KYC_STEP_UNSUPPORTED: {
    message: `Identity verification step is not supported`,
    code: "4027",
  },
  KYC_STEP_IN_PROGRESS: {
    message: "This step is already being submitted, please try again",
    code: "4029",
  },
  KYC_ID_DOCUMENT_NOT_REJECTED: {
    message:
      "A new ID document can only be submitted after the previous one is rejected or not verified",
    code: "4031",
  },
  KITCHEN_PHOTOS_REQUIRED: {
    message: "Please provide kitchen photos",
    code: "4033",
  },
  KYC_IDENTITY_VERIFICATION_IN_PROGRESS: {
    message:
      "Your identity verification is in progress, please try again shortly",
    code: "4032",
  },
  INVITATION_INVALID: {
    message: "This invitation is invalid or has expired",
    code: "4023",
  },
  INVITATION_EMAIL_IN_USE: {
    message: "This email already belongs to an account",
    code: "4024",
  },
  INVITATION_NOT_ALLOWED: "admin not allowed to manage invitations",
  INVITATION_ALREADY_PENDING:
    "A pending invitation already exists for this email",

  COMMON_CONFLICT: {
    message: "This item update was successfully, please refresh",
    code: "4034",
  },
  DISH_NOT_FOUND: {
    message: "Dish not found",
    code: "4035",
  },
  DISH_ARCHIVED: {
    message: "This dish is archived",
    code: "4036",
  },
  LISTING_NOT_FOUND: {
    message: "Listing not found",
    code: "4037",
  },
  LISTING_NOT_DRAFT: {
    message: "Only listing in draft can be updated",
    code: "4038",
  },
  ORDER_DEADLINE_INVALID: {
    message:
      "The order deadline is outside the allowed window, please increase the order deadline",
    code: "4039",
  },
  DELIVERY_DATE_OUT_OF_RANGE: {
    message: "The delivery date is too far ahead",
    code: "4040",
  },
  LISTING_DUPLICATE: {
    message: "This dish already has a listing for that delivery date",
    code: "4041",
  },
  LISTING_CAP_BELOW_RESERVED: {
    message: "Portion cap cannot be lower than the portions already ordered",
    code: "4042",
  },
  LISTING_NOT_OPEN: {
    message: "This listing is not taking orders",
    code: "4043",
  },
  ORDER_INSUFFICIENT_PORTIONS: {
    message: "Not enough portions left",
    code: "4044",
  },
  ORDER_PORTION_LIMIT_EXCEEDED: {
    message: "Quantity is above the limit per order",
    code: "4045",
  },
  COOK_KITCHEN_ADDRESS_MISSING: {
    message: "Please add your kitchen address first",
    code: "4047",
  },
  PRICING_OUT_OF_RANGE: {
    message: "This address is too far from the kitchen",
    code: "4048",
  },
  PRICING_QUOTE_EXPIRED: {
    message: "This price has expired, please review the new price",
    code: "4049",
  },
  PRICING_QUOTE_CHANGED: {
    message: "The price has changed, please review the new price",
    code: "4050",
  },
  GEO_LOOKUP_FAILED: {
    message: "We could not look up this location, please try again",
    code: "4051",
  },
  COMMON_INVALID_CURSOR: {
    message: "Invalid pagination cursor",
    code: "4052",
  },
  DISH_HAS_ACTIVE_ORDERS: {
    message:
      "This dish has orders on a published listing and cannot be changed",
    code: "4053",
  },
  MIXED_COOK_LISTINGS: {
    message: "All items must be from the same cook and delivery date",
    code: "4054",
  },
  COOK_KYC_INCOMPLETE: {
    message: "This cook is not accepting orders yet",
    code: "4055",
  },
};
