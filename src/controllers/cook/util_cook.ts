import { RouteError } from "configs/errors";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { countryTimezone } from "utils/dateTime";
import { errors } from "utils/errors";

export async function getCookTimezone(cookId: string): Promise<string> {
  const kitchen = await AddressEntity.findOneBy({
    userId: cookId,
    type: AddressType.KITCHEN_ADDRESS,
  });
  if (!kitchen) {
    throw new RouteError(errors.COOK_KITCHEN_ADDRESS_MISSING, 422);
  }
  return countryTimezone(kitchen.country);
}
