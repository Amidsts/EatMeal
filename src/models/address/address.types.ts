import { Point } from "typeorm";

export type GeoPoint = Point;

export function toGeoPoint(latitude: number, longitude: number): GeoPoint {
  return { type: "Point", coordinates: [longitude, latitude] };
}

export function fromGeoPoint(point: GeoPoint): { latitude: number; longitude: number } {
  const [longitude, latitude] = point.coordinates;
  return { latitude, longitude };
}

export enum AddressType {
  HOME_ADDRESS = "HOME_ADDRESS",
  KITCHEN_ADDRESS = "KITCHEN_ADDRESS",
  DELIVERY_ADDRESS = "DELIVERY_ADDRESS",
}
