import { RouteError } from "configs/errors";
import appConfig from "configs";
import { axiosApi } from "utils/helpers";
import createLogger, { ModuleType } from "utils/logger";
import { PaymentMethod } from "models/walletFunding/wallet_funding.types";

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

export async function createPaystackCustomer({
  email,
  firstName,
  lastName,
  phone,
}: {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
}): Promise<Record<string, any>> {
  const response = await axiosApi(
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
    throw new RouteError("Failed to set up wallet funding account", 500);
  }

  return response.data;
}

/**
 * Creates the NUBAN (dedicated virtual account) a customer funds their wallet
 * through.
 */
export async function createPaystackDedicatedAccount({
  customerCode,
}: {
  customerCode: string;
}): Promise<Record<string, any>> {
  const response = await axiosApi(
    `${PAYSTACK_BASE_URL}/dedicated_account`,
    "post",
    authHeaders(),
    {
      customer: customerCode
    },
  );

  if (!response.status) {
    logger.error("paystack dedicated account creation failed", {
      customerCode,
      response,
    });
    throw new RouteError("Failed to set up wallet funding account", 500);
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
  reference,
  channels,
}: {
  email: string;
  amount: number;
  reference: string;
  channels: string[];
}): Promise<Record<string, any>> {
  const response = await axiosApi(
    `${PAYSTACK_BASE_URL}/transaction/initialize`,
    "post",
    authHeaders(),
    {
      email,
      amount: amount * 100,
      reference,
      channels,
    },
  );

  if (!response.status) {
    logger.error("paystack transaction initialize failed", {
      email,
      reference,
      response,
    });
    throw new RouteError("Failed to initiate wallet funding", 500);
  }

  return response.data;
}

export async function verifyPaystackTransaction(
  reference: string,
): Promise<Record<string, any>> {
  const response = await axiosApi(
    `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`,
    "get",
    authHeaders(),
  );

  return response.data;
}
