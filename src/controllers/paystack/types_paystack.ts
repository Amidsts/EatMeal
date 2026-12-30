// Paystack API response shapes, taken from Paystack's OpenAPI spec
// (github.com/PaystackOSS/openapi, dist/paystack.yaml). Only the endpoints
// this codebase calls are typed. Fields the spec leaves untyped (sample value
// null, or arrays with no item schema) are `unknown`.

/** Every Paystack API response is wrapped in this envelope. */
export interface PaystackResponse<T> {
  status: boolean;
  message: string;
  data: T;
}

/** Not enumerated in the spec; values from Paystack's transaction docs. */
export type PaystackTransactionStatus =
  | "success"
  | "failed"
  | "abandoned"
  | "ongoing"
  | "pending"
  | "processing"
  | "queued"
  | "reversed";

/** Not enumerated in the spec; values from Paystack's transfer docs. */
export type PaystackTransferStatus =
  | "pending"
  | "success"
  | "failed"
  | "reversed"
  | "otp"
  | "abandoned"
  | "blocked"
  | "rejected"
  | "received"
  | "processing";

/** Customer as embedded in transactions and dedicated accounts. */
export interface PaystackCustomerSummary {
  id: number;
  first_name: string | null;
  last_name: string | null;
  email: string;
  customer_code: string;
  phone: string | null;
  metadata: Record<string, unknown> | null;
  risk_action: string;
  international_format_phone: string | null;
}

/** POST /customer */
export interface PaystackCustomer {
  transactions: unknown[];
  subscriptions: unknown[];
  authorizations: unknown[];
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  integration: number;
  domain: string;
  metadata: { calling_code?: string } | null;
  customer_code: string;
  risk_action: string;
  id: number;
  createdAt: string;
  updatedAt: string;
  identified: boolean;
  identifications: unknown | null;
}

/** GET /customer/:email_or_code */
export interface PaystackFetchedCustomer extends PaystackCustomer {
  created_at: string;
  updated_at: string;
  total_transactions: number;
  total_transaction_value: unknown[];
  dedicated_account: PaystackCustomerDedicatedAccount | null;
  dedicated_accounts: PaystackCustomerDedicatedAccount[] | null;
}

/** Dedicated account as embedded in GET /customer — no customer/assignment. */
export type PaystackCustomerDedicatedAccount = Omit<
  PaystackDedicatedAccount,
  "customer" | "assignment"
>;

/** POST /dedicated_account */
export interface PaystackDedicatedAccount {
  bank: { name: string; id: number; slug: string };
  account_name: string;
  account_number: string;
  assigned: boolean;
  currency: string;
  metadata: unknown | null;
  active: boolean;
  id: number;
  created_at: string;
  updated_at: string;
  assignment: {
    integration: number;
    assignee_id: number;
    assignee_type: string;
    expired: boolean;
    account_type: string;
    assigned_at: string;
    expired_at: string | null;
  };
  customer: PaystackCustomerSummary;
}

export interface PaystackAuthorization {
  authorization_code: string;
  bin: string | null;
  last4: string;
  exp_month: string;
  exp_year: string;
  channel: string;
  card_type: string;
  bank: string;
  country_code: string;
  brand: string;
  reusable: boolean;
  signature: string;
  account_name: string | null;
  receiver_bank_account_number: string | null;
  receiver_bank: string | null;
}

/**
 * GET /transaction/verify/:reference. Also the `data` of charge.* webhooks.
 * amount/requested_amount/fees are in kobo.
 */
export interface PaystackTransactionResponse {
  id: number;
  domain: string;
  status: PaystackTransactionStatus;
  reference: string;
  receipt_number: string | null;
  amount: number;
  message: string | null;
  gateway_response: string;
  paid_at: string | null;
  created_at: string;
  channel: string;
  currency: string;
  ip_address: string;
  metadata: unknown;
  log: {
    start_time: number;
    time_spent: number;
    attempts: number;
    errors: number;
    success: boolean;
    mobile: boolean;
    input: unknown[];
    history: { type: string; message: string; time: number }[];
  } | null;
  fees: number | null;
  fees_split: unknown | null;
  authorization: PaystackAuthorization;
  customer: PaystackCustomerSummary;
  plan: string | null;
  split: Record<string, unknown>;
  order_id: unknown | null;
  paidAt: string | null;
  createdAt: string;
  requested_amount: number;
  pos_transaction_data: unknown | null;
  source: unknown | null;
  fees_breakdown: unknown | null;
  connect: unknown | null;
  transaction_date: string;
  plan_object: Record<string, unknown>;
  subaccount: Record<string, unknown>;
}

/** Fields shared by POST /transfer and GET /transfer/verify. amount is in kobo. */
interface PaystackTransferBase {
  amount: number;
  currency: string;
  domain: string;
  failures: unknown | null;
  id: number;
  integration: number;
  reason: string;
  reference: string;
  source: string;
  source_details: unknown | null;
  status: PaystackTransferStatus;
  titan_code: string | null;
  transfer_code: string;
  transferred_at: string | null;
  createdAt: string;
  updatedAt: string;
}

/** POST /transfer — recipient is the numeric recipient id here. */
export interface PaystackInitiatedTransfer extends PaystackTransferBase {
  transfersessionid: unknown[];
  transfertrials: unknown[];
  request: number;
  recipient: number;
}

export interface PaystackTransferRecipient {
  active: boolean;
  createdAt: string;
  currency: string;
  domain: string;
  email: string;
  id: number;
  integration: number;
  metadata: Record<string, unknown> | null;
  name: string;
  recipient_code: string;
  type: string;
  updatedAt: string;
  is_deleted: boolean;
  details: {
    authorization_code: string | null;
    account_number: string;
    account_name: string;
    bank_code: string;
    bank_name: string;
  };
}

/**
 * GET /transfer/verify/:reference — recipient is expanded. Also the `data` of
 * transfer.* webhooks.
 */
export interface PaystackTransfer extends PaystackTransferBase {
  recipient: PaystackTransferRecipient;
  session: { provider: string | null; id: string | null };
  gateway_response: string | null;
}

// Webhooks: not in the OpenAPI spec. Per Paystack's webhook docs, `data` is
// the same object the matching verify endpoint returns. Declared as type
// aliases (not interfaces) so they're storable as webhook_events.payload
// (Record<string, unknown>).
export type PaystackChargeWebhookEvent = {
  event: `charge.${string}`;
  data: PaystackTransactionResponse;
};

export type PaystackTransferWebhookEvent = {
  event: "transfer.success" | "transfer.failed";
  data: PaystackTransfer;
};

export type PaystackOtherWebhookEvent = {
  event: string;
  data: unknown;
};

export type PaystackWebhookEvent =
  | PaystackChargeWebhookEvent
  | PaystackTransferWebhookEvent
  | PaystackOtherWebhookEvent;

export interface PaystackResolvedAccount {
  account_number: string;
  account_name: string;
  bank_id: number;
}

export interface PaystackBank {
  id: number;
  name: string;
  slug: string;
  code: string;
  longcode: string;
  gateway: string | null;
  pay_with_bank: boolean;
  supports_transfer: boolean;
  available_for_direct_debit: boolean;
  active: boolean;
  country: string;
  currency: string;
  type: string;
  is_deleted: boolean;
  createdAt: string;
  updatedAt: string;
}
