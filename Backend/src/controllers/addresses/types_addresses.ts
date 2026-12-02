export type LatLng = { latitude: number; longitude: number };

export type createAddressParams = {
  street: string;
  city: string;
  state: string;
  country: string;
  latitude: number;
  longitude: number;
  formattedAddress: string;
  userId: string
};
