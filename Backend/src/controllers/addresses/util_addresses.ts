import { AddressEntity } from "models/address/address.entity";
import { fromGeoPoint } from "models/address/address.types";
import { CustomerProfileEntity } from "models/customerProfile/customer_profile.entity";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { IsNull } from "typeorm";

export type LatLng = { latitude: number; longitude: number };

export async function getCustomerDefaultAddress(
  customerId: string,
): Promise<AddressEntity | null> {
  const profile = await CustomerProfileEntity.findOne({
    select: { userId: true, defaultAddressId: true },
    where: { userId: customerId },
  });
  if (!profile?.defaultAddressId) return null;

  return AddressEntity.findOneBy({
    id: profile.defaultAddressId,
    userId: customerId,
    deletedAt: IsNull(),
  });
}

export async function getCookPickupPoint(cookId: string): Promise<LatLng | null> {
  const profile = await CookProfileEntity.findOne({
    select: { userId: true, pickupLocation: true },
    where: { userId: cookId },
  });
  return profile?.pickupLocation ? fromGeoPoint(profile.pickupLocation) : null;
}

export function formatAddress(
  address: Pick<AddressEntity, "line1" | "line2" | "area" | "city" | "state">,
): string {
  return [address.line1, address.line2, address.area, address.city, address.state]
    .filter(Boolean)
    .join(", ");
}
