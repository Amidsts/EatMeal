import { RouteError } from "configs/errors";
import { getStringFlag } from "controllers/featureFlag";
import { FlagKeys } from "controllers/featureFlag/flagKeys";
import { handlePaystack } from "controllers/paystack/handlePaystackTransaction";
import { Provider } from "utils/types";
import { TransactionProviderHandler } from "./types_providers";

export { TransactionProviderHandler } from "./types_providers";

export async function getProviderHandler(): Promise<{
  provider: Provider;
  handler: TransactionProviderHandler;
}> {
  const provider = await getStringFlag(
    FlagKeys.ACTIVE_PROVIDER,
    Provider.PAYSTACK,
  );

  const providerHandler = providerHandlers[provider];
  if (!providerHandler) {
    throw new RouteError(`Unsupported transaction provider: ${provider}`, 400);
  }

  return { provider: provider as Provider, handler: providerHandler };
}

export const providerHandlers: Record<
  string,
  TransactionProviderHandler
> = {
  [Provider.PAYSTACK]: handlePaystack,
};
