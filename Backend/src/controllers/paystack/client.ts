import { IntegrationError } from "configs/errors";
import appConfig from "configs";
import { axiosApi } from "utils/helpers";
import createLogger, { ModuleType } from "utils/logger";
import { PaymentMethod } from "models/walletFunding/wallet_funding.types";
import {
  PaystackCustomer,
  PaystackDedicatedAccount,
  PaystackFetchedCustomer,
  PaystackInitializedTransaction,
  PaystackInitiatedTransfer,
  PaystackResolvedAccount,
  PaystackResponse,
  PaystackTransactionResponse,
  PaystackTransfer,
  PaystackTransferRecipient,
} from "./types_paystack";

const logger = createLogger(ModuleType.Controller, "PAYSTACK_CLIENT");

const { paystackSecretKey } = appConfig;

const PAYSTACK_BASE_URL = "https://api.paystack.co";

export const channelPaymentMethod: Record<string, PaymentMethod> = {
  card: PaymentMethod.CARD,
  ussd: PaymentMethod.USSD,
  dedicated_nuban: PaymentMethod.BANK_TRANSFER,
};

function authHeaders() {
  return {
    headers: {
      Authorization: `Bearer ${paystackSecretKey}`,
      "Content-Type": "application/json",
    },
  };
}

export async function getOrCreatePaystackCustomer({
  email,
  firstName,
  lastName,
  phone,
}: {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
}): Promise<PaystackCustomer | PaystackFetchedCustomer> {
  const customer = await fetchPaystackCustomer(email);
  if (customer) {
    logger.info("paystack customer already exists", {
      email,
      customerCode: customer.customer_code,
    });
    return customer;
  }

  const response = await axiosApi<PaystackResponse<PaystackCustomer>>(
    `${PAYSTACK_BASE_URL}/customer`,
    "post",
    authHeaders(),
    {
      email,
      first_name: firstName,
      last_name: lastName,
      phone,
    },
  );

  if (!response.status) {
    logger.error("paystack customer creation failed", { email, response });
    throw new IntegrationError("Failed to set up wallet funding account", 500);
  }

  return response.data;
}

async function fetchPaystackCustomer(
  emailOrCode: string,
): Promise<PaystackFetchedCustomer | null> {
  try {
    const response = await axiosApi<PaystackResponse<PaystackFetchedCustomer>>(
      `${PAYSTACK_BASE_URL}/customer/${encodeURIComponent(emailOrCode)}`,
      "get",
      authHeaders(),
    );
    return response?.status ? response.data : null;
  } catch (error: any) {
    if (error?.response?.status === 404) return null;

    logger.error("paystack customer lookup failed", {
      emailOrCode,
      status: error?.response?.status,
      error: error?.message,
    });
    throw new IntegrationError("Failed to set up wallet funding account", 500);
  }
}

export async function createPaystackDedicatedAccount({
  customerCode,
}: {
  customerCode: string;
}): Promise<PaystackDedicatedAccount> {
  const response = await axiosApi<PaystackResponse<PaystackDedicatedAccount>>(
    `${PAYSTACK_BASE_URL}/dedicated_account`,
    "post",
    authHeaders(),
    {
      customer: customerCode,
    },
  );

  if (!response.status) {
    logger.error("paystack dedicated account creation failed", {
      customerCode,
      response,
    });
    throw new IntegrationError("Failed to set up wallet funding account", 500);
  }

  return response.data;
}

/**
 * Starts a card/USSD charge — returns a checkout authorization_url, the
 * customer completes payment there, and the webhook confirms success.
 */
export async function initializeTransaction({
  email,
  amount,
  channels,
}: {
  email: string;
  amount: number;
  channels: string[];
}): Promise<PaystackInitializedTransaction> {
  const response = await axiosApi<
    PaystackResponse<PaystackInitializedTransaction>
  >(`${PAYSTACK_BASE_URL}/transaction/initialize`, "post", authHeaders(), {
    email,
    amount: amount * 100,
    channels,
  });

  if (!response.status) {
    logger.error("paystack transaction initialize failed", {
      email,
      response,
    });
    throw new IntegrationError("Failed to initiate wallet funding", 500);
  }

  return response.data;
}

export async function fetchPaystackTransaction(
  reference: string,
): Promise<PaystackTransactionResponse> {
  const response = await axiosApi<PaystackResponse<PaystackTransactionResponse>>(
    `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`,
    "get",
    authHeaders(),
  );

  return response.data;
}

/**
 * Sends money out of the Paystack balance. Throws (axios) on non-2xx or
 * timeout — callers must treat a timeout/5xx as "unknown", never as rejected.
 */
export async function initiatePaystackTransfer({
  amountKobo,
  recipientCode,
  reference,
}: {
  amountKobo: number;
  recipientCode: string;
  reference: string;
}): Promise<PaystackResponse<PaystackInitiatedTransfer>> {
  return axiosApi<PaystackResponse<PaystackInitiatedTransfer>>(
    `${PAYSTACK_BASE_URL}/transfer`,
    "post",
    authHeaders(),
    {
      source: "balance",
      amount: amountKobo,
      recipient: recipientCode,
      reference,
    },
  );
}

export async function verifyPaystackTransfer(
  reference: string,
): Promise<PaystackTransfer> {
  const response = await axiosApi<PaystackResponse<PaystackTransfer>>(
    `${PAYSTACK_BASE_URL}/transfer/verify/${encodeURIComponent(reference)}`,
    "get",
    authHeaders(),
  );

  return response.data;
}

export async function resolveBankAccount({
  accountNumber,
  bankCode,
}: {
  accountNumber: string;
  bankCode: string;
}): Promise<PaystackResolvedAccount | null> {
  try {
    const response = await axiosApi<PaystackResponse<PaystackResolvedAccount>>(
      `${PAYSTACK_BASE_URL}/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
      "get",
      authHeaders(),
    );
    return response?.status ? response.data : null;
  } catch (error: any) {
    if (error?.response?.status === 422 || error?.response?.status === 400) {
      return null;
    }

    logger.error("paystack bank account resolve failed", {
      bankCode,
      status: error?.response?.status,
      error: error?.message,
    });
    throw new IntegrationError("Failed to verify bank account", 500);
  }
}

export async function createTransferRecipient({
  name,
  accountNumber,
  bankCode,
  currency,
}: {
  name: string;
  accountNumber: string;
  bankCode: string;
  currency: string;
}): Promise<PaystackTransferRecipient> {
  const response = await axiosApi<PaystackResponse<PaystackTransferRecipient>>(
    `${PAYSTACK_BASE_URL}/transferrecipient`,
    "post",
    authHeaders(),
    {
      type: "nuban",
      name,
      account_number: accountNumber,
      bank_code: bankCode,
      currency,
    },
  );

  if (!response.status) {
    logger.error("paystack transfer recipient creation failed", {
      bankCode,
      response,
    });
    throw new IntegrationError("Failed to set up payout bank account", 500);
  }

  return response.data;
}
