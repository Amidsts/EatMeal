import appConfig from "configs";
import { IntegrationError } from "configs/errors";
import {
  GeocodingProviderHandler,
  ReverseGeocodeResult,
} from "controllers/geocodingProviders/types_geocodingProviders";
import { axiosApi } from "utils/helpers";

type GoogleAddressComponent = { long_name: string; types: string[] };
type GoogleGeocodeResponse = {
  status: string;
  error_message?: string;
  results: { formatted_address: string; address_components: GoogleAddressComponent[] }[];
};

const GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json";

export const googleGeocoding: GeocodingProviderHandler = {
  async reverse(latitude, longitude): Promise<ReverseGeocodeResult | null> {
    const res = await axiosApi<GoogleGeocodeResponse>(GEOCODE_URL, "get", {
      params: {
        latlng: `${latitude},${longitude}`,
        key: appConfig.googleMapsApiKey,
        language: "en",
      },
      timeout: 5000,
    });

    if (res.status === "ZERO_RESULTS") return null;
    if (res.status !== "OK") {
      throw new IntegrationError(`Google geocoding failed: ${res.status} ${res.error_message ?? ""}`.trim());
    }

    const [best] = res.results;
    const component = (...types: string[]) =>
      types
        .map((type) => best.address_components.find((c) => c.types.includes(type))?.long_name)
        .find(Boolean) ?? null;
    const street = [component("street_number"), component("route")].filter(Boolean).join(" ");

    return {
      street: street || null,
      city: component("locality", "postal_town", "administrative_area_level_2"),
      state: component("administrative_area_level_1"),
      country: component("country"),
      formattedAddress: best.formatted_address,
    };
  },
};
