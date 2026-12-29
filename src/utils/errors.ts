export const errors = {
  INVALID_TOKEN: {
    message: "invalid token",
    code: "invalid_token",
  },
  ACCOUNT_SUSPENDED: {
    message: "Your account is suspended. You can only view your data",
    code: "account_suspended",
  },
  NOT_A_CUSTOMER: (name: string) => ({
    message: `${name} is not a customer`,
    code: "not_a_customer",
  }),
  CART_UPDATE_IN_PROGRESS: {
    message: "Your cart is being updated, please try again",
    code: "cart_update_in_progress",
  },
  //   CANNOT_ORDER_OWN_MEAL: (mealName: string) =>
  //     `You cannot add your own meal (${mealName}) to your cart`,
  //   CANNOT_ADD_MEAL_TO_CART: (mealId: string) =>
  //     `Meal ${mealId} could not be added to your cart: meal not found or invalid quantity`,
  PAYOUT_BELOW_MINIMUM: (min: number) => ({
    message: `payout amount must be at least ${min}`,
    code: "payout_below_minimum",
  }),
  PAYOUT_IN_PROGRESS: {
    message: "A payout is already in progress",
    code: "payout_in_progress",
  },
  PAYOUT_DAILY_LIMIT_EXCEEDED: {
    message: "Daily payout limit exceeded",
    code: "payout_daily_limit_exceeded",
  },
  PAYOUT_ABOVE_MAXIMUM: (max: number) => ({
    message: `payout amount must be at most ${max}`,
    code: "payout_above_maximum",
  }),
  IDEMPOTENCY_KEY_REUSED: {
    message: "Idempotency-Key already used for another request",
    code: "idempotency_key_reused",
  },
  PAYOUT_ACCOUNT_MISSING: {
    message: "Please set up a payout bank account first",
    code: "payout_account_missing",
  },
  WALLET_FUNDING_NOT_FOUND: {
    message: "Wallet funding not found",
    code: "wallet_funding_not_found",
  },
  WALLET_FUNDING_NOT_AWAITING_APPROVAL: {
    message: "Wallet funding is not awaiting approval",
    code: "wallet_funding_not_in_review",
  },
  WALLET_FUNDING_IN_PROGRESS: {
    message: "This wallet funding is already being processed",
    code: "wallet_funding_in_progress",
  },
  WALLET_OPS_NOT_ALLOWED: {
    message: "admin not allowed to manage wallet fundings",
    code: "wallet_ops_not_allowed",
  },
  NUBAN_NOT_FOUND: {
    message: "Please claim your NUBAN before funding your wallet",
    code: "nuban_not_found",
  },
  CONFIG_NOT_ALLOWED: {
    message: "admin not allowed to manage config",
    code: "config_not_allowed",
  },
  CONFIG_KEY_UNKNOWN: (key: string) => ({
    message: `Config key "${key}" not found`,
    code: "config_key_unknown",
  }),
  CONFIG_VALUE_INVALID: (key: string, valueType: string) => ({
    message: `Value for "${key}" must be a valid ${valueType}`,
    code: "config_value_invalid",
  }),
  CONFIG_VALUE_WRONG_TYPE: (key: string, expected: string) => ({
    message: `Config "${key}" is not a ${expected}`,
    code: "config_value_wrong_type",
  }),
  CONFIG_VALUE_OUT_OF_BOUNDS: (key: string) => ({
    message: `Value for "${key}" is outside its allowed bounds`,
    code: "config_value_out_of_bounds",
  }),
  CONFIG_WHITELIST_INVALID: (key: string) => ({
    message: `Value for "${key}" must be a non-empty list of admin user IDs`,
    code: "config_whitelist_invalid",
  }),
  CONFIG_CANNOT_REMOVE_SELF: {
    message: "You cannot remove yourself from the config admin whitelist",
    code: "config_cannot_remove_self",
  },
  TOO_MANY_REQUESTS: {
    message: "Too many requests, please try again later",
    code: "too_many_requests",
  },
  ACCOUNT_NOT_FOUND: {
    message: "Account does not exist",
    code: "account_not_found",
  },
  BANK_ACCOUNT_NOT_RESOLVED: {
    message: "Bank account could not be verified",
    code: "bank_account_not_resolved",
  },
  BANK_ACCOUNT_NOT_FOUND: {
    message: "No payout bank account found",
    code: "bank_account_not_found",
  },
  EMAIL_REQUIRED: {
    message: "email is required",
    code: "email_required",
  },

  ACCOUNT_EXISTS: {
    message: "An account already exists, please sign in",
    code: "account_exists",
  },
  AUTH_PHONE_TAKEN: {
    message: "This phone number is already taken",
    code: "auth_phone_taken",
  },
  OTP_INVALID: {
    message: "Invalid code",
    code: "otp_invalid",
  },
  OTP_EXPIRED: {
    message: "This code has expired, please request a new one",
    code: "otp_expired",
  },
  SESSION_EXPIRED: {
    message: "Session expired. Please login again",
    code: "session_expired",
  },
  AUTH_LOGIN_IN_PROGRESS: {
    message: "A login is already in progress, please try again",
    code: "auth_login_in_progress",
  },
  AUTH_ACCOUNT_DEACTIVATED: {
    message: "Your account has been deactivated",
    code: "auth_account_deactivated",
  },
  ACCOUNT_NOT_ACTIVE: {
    message: "Your account is not active yet",
    code: "account_not_active",
  },
  ACCOUNT_STATUS_TRANSITION_NOT_ALLOWED: (from: string, to: string) => ({
    message: `Account status transition not allowed`,
    code: "status_change_not_allowed",
  }),
  ONBOARDING_ROLE_ALREADY_SET: {
    message: "You have already chosen a role",
    code: "onboarding_role_already_set",
  },
  ONBOARDING_ROLE_NOT_ALLOWED: {
    message: "This role cannot be chosen",
    code: "onboarding_role_not_allowed",
  },
  ADDRESS_NOT_SUPPORTED: {
    message: "This address is out of scope",
    code: "address_not_supported",
  },
  ADDRESS_NOT_FOUND: {
    message: "Address not found",
    code: "address_not_found",
  },
  ADDRESS_ALREADY_VERIFIED: (role: string) => ({
    message: `Address already verified for ${role.toLowerCase()}`,
    code: "address_already_verified",
  }),
  KYC_UPLOAD_INVALID: {
    message:
      "We could not use this file, please upload a JPEG, PNG, WEBP or PDF",
    code: "kyc_upload_invalid",
  },
  KYC_NOT_REQUIRED: {
    message: "Operation not supported for your account",
    code: "kyc_not_required",
  },
  KYC_STEP_UNSUPPORTED: {
    message: `Identity verification step is not supported`,
    code: "kyc_step_unsupported",
  },
  KYC_STEP_IN_PROGRESS: {
    message: "This step is already being submitted, please try again",
    code: "kyc_step_in_progress",
  },
  KYC_ID_DOCUMENT_NOT_REJECTED: {
    message:
      "A new ID document can only be submitted after the previous one is rejected or not verified",
    code: "kyc_id_document_not_rejected",
  },
  KITCHEN_PHOTOS_REQUIRED: {
    message: "Please provide kitchen photos",
    code: "kitchen_photos_required",
  },
  KYC_IDENTITY_VERIFICATION_IN_PROGRESS: {
    message:
      "Your identity verification is in progress, please try again shortly",
    code: "kyc_in_progress",
  },
  INVITATION_INVALID: {
    message: "This invitation is invalid or has expired",
    code: "invitation_invalid",
  },
  INVITATION_EMAIL_IN_USE: {
    message: "This email already belongs to an account",
    code: "invitation_email_in_use",
  },
  INVITATION_NOT_ALLOWED: {
    message: "admin not allowed to manage invitations",
    code: "invitation_not_allowed",
  },
  INVITATION_ALREADY_PENDING: {
    message: "A pending invitation already exists for this email",
    code: "invitation_already_pending",
  },

  COMMON_CONFLICT: {
    message: "This item update was successfully, please refresh",
    code: "common_conflict",
  },
  DISH_NOT_FOUND: {
    message: "Dish not found",
    code: "dish_not_found",
  },
  DISH_ARCHIVED: {
    message: "This dish is archived",
    code: "dish_archived",
  },
  LISTING_NOT_FOUND: {
    message: "Listing not found",
    code: "listing_not_found",
  },
  LISTING_NOT_DRAFT: {
    message: "Only listing in draft can be updated",
    code: "listing_not_draft",
  },
  ORDER_DEADLINE_INVALID: {
    message:
      "The order deadline is outside the allowed window, please increase the order deadline",
    code: "order_deadline_invalid",
  },
  DELIVERY_DATE_OUT_OF_RANGE: {
    message: "The delivery date is too far ahead",
    code: "delivery_date_out_of_range",
  },
  LISTING_DUPLICATE: {
    message: "This dish already has a listing for that delivery date",
    code: "listing_duplicate",
  },
  LISTING_NOT_OPEN: {
    message: "This listing is not taking orders",
    code: "listing_not_open",
  },
  ORDER_INSUFFICIENT_PORTIONS: {
    message: "Not enough portions left",
    code: "order_insufficient_portions",
  },
  ORDER_PORTION_LIMIT_EXCEEDED: {
    message: "Quantity is above the limit per order",
    code: "order_portion_limit_exceeded",
  },
  COOK_KITCHEN_ADDRESS_MISSING: {
    message: "Please add your kitchen address first",
    code: "cook_kitchen_address_missing",
  },
  PRICING_OUT_OF_RANGE: {
    message: "This address is too far from the kitchen",
    code: "pricing_out_of_range",
  },
  GEO_LOOKUP_FAILED: {
    message: "We could not look up this location, please try again",
    code: "geo_lookup_failed",
  },
  COMMON_INVALID_CURSOR: {
    message: "Invalid pagination cursor",
    code: "common_invalid_cursor",
  },
  DISH_HAS_ACTIVE_ORDERS: {
    message:
      "This dish has orders on a published listing and cannot be changed",
    code: "dish_has_active_orders",
  },
  MIXED_COOK_LISTINGS: {
    message: "All items must be from the same cook and delivery date",
    code: "mixed_cook_listings",
  },
  COOK_KYC_INCOMPLETE: {
    message: "This cook is not accepting orders yet",
    code: "cook_kyc_incomplete",
  },
  WALLET_NOT_FOUND: {
    message: "Wallet not found",
    code: "wallet_not_found",
  },
  WALLET_INSUFFICIENT_BALANCE: {
    message: "Your available balance is not enough",
    code: "wallet_insufficient_balance",
  },
  TRANSFER_NOT_FOUND: {
    message: "Transfer not found",
    code: "transfer_not_found",
  },
  TRANSFER_QUOTE_NOT_FOUND: {
    message: "Transfer quote not found",
    code: "transfer_quote_not_found",
  },
  TRANSFER_QUOTE_AMOUNT_NOT_POSITIVE: {
    message: "this transfer quote amount is not positive",
    code: "transfer_quote_amount_invalid",
  },
  TRANSFER_QUOTE_USED: {
    message: "this transfer quote is already used",
    code: "transfer_quote_used",
  },
  TRANSFER_ALREADY_EXECUTED: {
    message: "this transfer has already been executed",
    code: "transfer_already_executed",
  },
  TRANSFER_INVARIANT_VIOLATION: (reason: string) => ({
    message: `transfer invariant violated: ${reason}`,
    code: "transfer_invariant_violation",
  }),
  PAYOUT_NOT_FOUND: {
    message: "payout not found",
    code: "payout_not_found",
  },
  PAYOUT_STATUS_NOT_ALLOWED: (action: string, status: string) => ({
    message: `cannot ${action} a payout in status ${status}`,
    code: "payout_status_not_allowed",
  }),
  UNAUTHORISED: {
    message: "unauthorised",
    code: "unauthorised",
  },
  VALIDATION_FAILED: (message: string) => ({
    message: message,
    code: "validation_failed",
  }),
  ROUTE_NOT_FOUND: {
    message: "Not found!",
    code: "route_not_found",
  },
  INVALID_JSON: {
    message: "Invalid JSON payload",
    code: "invalid_json",
  },
  INVALID_WEBHOOK_EVENT: {
    message: "Invalid webhook event",
    code: "invalid_webhook_event",
  },
  INTERNAL_ERROR: {
    message: "Something went wrong, try again later",
    code: "internal_error",
  },
  LOCK_ALREADY_ACQUIRED: {
    message: "Lock is already acquired.",
    code: "lock_already_acquired",
  },
  GEO_PROVIDER_UNSUPPORTED: (provider: string) => ({
    message: `Unsupported geocoding provider: ${provider}`,
    code: "geo_provider_unsupported",
  }),
  KYC_PROVIDER_UNSUPPORTED: (provider: string) => ({
    message: `Unsupported identity provider: ${provider}`,
    code: "kyc_provider_unsupported",
  }),
  PAYMENT_PROVIDER_UNSUPPORTED: (provider: string) => ({
    message: `Unsupported transaction provider: ${provider}`,
    code: "payment_provider_unsupported",
  }),
  SESSION_CRITERIA_INVALID: {
    message: "cannot revoke session with invalid criteria",
    code: "session_criteria_invalid",
  },
  USER_NOT_A_COOK: {
    message: "The specified user is not a cook",
    code: "user_not_a_cook",
  },
  FAVOURITE_COOK_NOT_FOUND: {
    message: "Favourite cook not found",
    code: "favourite_cook_not_found",
  },
  REVIEW_SELF_NOT_ALLOWED: {
    message: "Users cannot review themselves",
    code: "review_self_not_allowed",
  },
  FUND_BY_NUBAN_ONLY: {
    message: "Bank transfer funding happens by transferring directly to your Nuban.",
    code: "fund_by_nuban_only",
  },
  LISTING_DATE_RANGE_INVALID: (maxDays: number) => ({
    message: `end date must be on or after start date and at most ${maxDays} days later`,
    code: "listing_date_range_invalid",
  }),
  LISTING_NOT_PUBLISHABLE: {
    message: "only listings in draft can be published",
    code: "listing_not_publishable",
  },
  PICKUP_WINDOW_INVALID: {
    message: "pickup window must start before it ends",
    code: "pickup_window_invalid",
  },
  PICKUP_WINDOW_WRONG_DATE: {
    message: "pickup window must fall on the delivery date",
    code: "pickup_window_wrong_date",
  },
  DELIVERY_DATE_IN_PAST: {
    message: "delivery date must be in the future",
    code: "delivery_date_in_past",
  },
  ORDER_DEADLINE_IN_PAST: {
    message: "order deadline must be in the future",
    code: "order_deadline_in_past",
  },
  ORDER_DEADLINE_TOO_LATE: {
    message: "order deadline must be before the delivery date",
    code: "order_deadline_too_late",
  },
  PORTION_LIMIT_INVALID: {
    message: "maxPortionsPerOrder cannot exceed maxPortion",
    code: "portion_limit_invalid",
  },
};
