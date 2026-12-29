import { RouteError } from "configs/errors";
import { getStringConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { handlePaystack } from "controllers/paystack/handlePaystackTransaction";
import { Provider } from "utils/types";
import { TransactionProviderHandler } from "./types_providers";
import { errors } from "utils/errors";

export { TransactionProviderHandler } from "./types_providers";

export async function getProviderHandler(): Promise<{
  provider: Provider;
  handler: TransactionProviderHandler;
}> {
  const provider = await getStringConfig(
    ConfigKeys.ACTIVE_PROVIDER,
    Provider.PAYSTACK,
  );

  const providerHandler = providerHandlers[provider];
  if (!providerHandler) {
    throw new RouteError(errors.PAYMENT_PROVIDER_UNSUPPORTED(provider), 400);
  }

  return { provider: provider as Provider, handler: providerHandler };
}

export const providerHandlers: Record<
  string,
  TransactionProviderHandler
> = {
  [Provider.PAYSTACK]: handlePaystack,
};
