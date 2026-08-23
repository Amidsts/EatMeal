import { RouteError } from "configs/errors";
import appConfig from "configs";
import { axiosApi } from "utils/helpers";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Controller, "PAYSTACK_CLIENT");

const { paystackSecretKey, paystackPreferredBank } = appConfig;

const PAYSTACK_BASE_URL = "https://api.paystack.co";

function authHeaders() {
  return {
    headers: {
      Authorization: `Bearer ${paystackSecretKey}`,
      "Content-Type": "application/json",
    },
  };
}

/**
 * Creates the Paystack customer a dedicated virtual account gets assigned to.
 * https://docs-v2.paystack.com/docs/api/customer/
 */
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
 * through. Requires an existing Paystack customer.
 * https://docs-v2.paystack.com/docs/api/dedicated-virtual-account/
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
      customer: customerCode,
      preferred_bank: paystackPreferredBank,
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
