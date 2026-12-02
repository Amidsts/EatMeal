import { Point } from "typeorm";

export type GeoPoint = Point;

export function toGeoPoint(latitude: number, longitude: number): GeoPoint {
  return { type: "Point", coordinates: [longitude, latitude] };
}

export function fromGeoPoint(point: GeoPoint): { latitude: number; longitude: number } {
  const [longitude, latitude] = point.coordinates;
  return { latitude, longitude };
}

export enum VehicleType {
  BICYCLE = "BICYCLE",
  MOTORCYCLE = "MOTORCYCLE",
  CAR = "CAR",
}

export enum AddressType {
  HOME_ADDRESS = "HOME_ADDRESS",
  KITCHEN_ADDRESS = "KITCHEN_ADDRESS",
}
