export interface MatchQuery {
  pickupLat: number;
  pickupLng: number;
  radiusMeters: number;
  excludeRiderIds: string[];
}

export interface DispatchRider {
  riderId: string;
  distanceMeters: number;
}

export interface UpdateRiderAvailabilityPayload {
  riderId: string;
  online: boolean;
  latitude: number;
  longitude: number;
}

export interface RiderDeliveryActionPayload {
  riderId: string;
  deliveryId: string;
}

export interface FailDeliveryPayload extends RiderDeliveryActionPayload {
  note: string;
}
