import { InternalError } from "configs/errors";
import { getStringConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import { handleDidit } from "controllers/didit/handleDidit";
import { KycProvider } from "models/kyc/kyc.types";
import { IdentityProviderHandler } from "./types_identityProviders";

export {
  IdentityProviderHandler,
  IdentityProviderSession,
  IdentitySessionMetadata,
  StartIdentitySessionParams,
} from "./types_identityProviders";

export const identityProviderHandlers: Partial<
  Record<KycProvider, IdentityProviderHandler>
> = {
  [KycProvider.DIDIT]: handleDidit,
};

export async function getIdentityProviderHandler(): Promise<{
  provider: KycProvider;
  handler: IdentityProviderHandler;
}> {
  const provider = (await getStringConfig(
    ConfigKeys.ACTIVE_IDENTITY_PROVIDER,
    KycProvider.DIDIT,
  )) as KycProvider;

  const handler = identityProviderHandlers[provider];
  if (!handler) {
    throw new InternalError(`Unsupported identity provider: ${provider}`);
  }

  return { provider, handler };
}
