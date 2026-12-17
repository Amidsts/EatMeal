export enum GeocodingProvider {
  GOOGLE = "GOOGLE",
}

export type ReverseGeocodeResult = {
  street: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  countryCode: string | null;
  formattedAddress: string;
};

export interface GeocodingProviderHandler {
  reverse: (latitude: number, longitude: number) => Promise<ReverseGeocodeResult | null>;
}
