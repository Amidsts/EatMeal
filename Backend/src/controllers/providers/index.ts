import { RouteError } from "configs/errors";
import { getStringFlag } from "controllers/featureFlag";
import { FlagKeys } from "controllers/featureFlag/flagKeys";
import {
  initializeTransaction as initializePaystackTransaction,
  verifyPaystackTransaction,
} from "controllers/paystack/client";
import { Provider } from "utils/types";
import { TransactionProviderHandler } from "./types_providers";

export { TransactionProviderHandler } from "./types_providers";

export async function getActivePaymentProviderHandler(): Promise<{
  provider: Provider;
  handler: TransactionProviderHandler;
}> {
  const provider = await getStringFlag(
    FlagKeys.ACTIVE_PROVIDER,
    Provider.PAYSTACK,
  );

  const providerHandler = transactionProviderHandlers[provider];
  if (!providerHandler) {
    throw new RouteError(`Unsupported payment provider: ${provider}`, 400);
  }

  return { provider: provider as Provider, handler: providerHandler };
}

export const transactionProviderHandlers: Record<
  string,
  TransactionProviderHandler
> = {
  [Provider.PAYSTACK]: {
    initializeTransaction: initializePaystackTransaction,
    verifyTransaction: verifyPaystackTransaction,
  },
};
