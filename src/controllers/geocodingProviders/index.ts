import { InternalError } from "configs/errors";
import { googleGeocoding } from "configs/locationLibray/google";
import { getStringConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import {
  GeocodingProvider,
  GeocodingProviderHandler,
} from "./types_geocodingProviders";

export * from "./types_geocodingProviders";

export const geocodingProviderHandlers: Partial<
  Record<GeocodingProvider, GeocodingProviderHandler>
> = {
  [GeocodingProvider.GOOGLE]: googleGeocoding,
};

export async function getGeocodingProviderHandler(): Promise<GeocodingProviderHandler> {
  const provider = (await getStringConfig(
    ConfigKeys.ACTIVE_GEOCODING_PROVIDER,
    GeocodingProvider.GOOGLE,
  )) as GeocodingProvider;

  const handler = geocodingProviderHandlers[provider];
  if (!handler) {
    throw new InternalError(`Unsupported geocoding provider: ${provider}`);
  }

  return handler;
}
