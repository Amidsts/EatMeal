import { RouteError } from "configs/errors";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { RiderProfileEntity } from "models/riderProfile/rider_profile.entity";
import { UserRole } from "controllers/users/types_users";
import { getUser } from "controllers/auth/util_auth";
import { getArrayConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { createAddressParams } from "./types_addresses";

const logger = createLogger(ModuleType.Controller, "ADDRESSES");

export async function createAddress(params: createAddressParams) {
  logger.info("save address request", { ...params });

  const supportedCountries = await getArrayConfig<string>(
    ConfigKeys.ADDRESS_SUPPORTED_COUNTRIES,
    ["NG"],
  );
  const country = params.country.trim().toUpperCase();
  if (!supportedCountries.includes(country)) {
    logger.info("address country not supported", { country });
    throw new RouteError(errors.ADDRESS_NOT_SUPPORTED, 422);
  }

  const { userId } = params;
  const user = await getUser(userId);

  const existingAddress = await AddressEntity.findOneBy({ userId });
  const address = await AddressEntity.save({
    ...params,
    id: existingAddress?.id,
    type:
      user.role === UserRole.COOK
        ? AddressType.KITCHEN_ADDRESS
        : AddressType.HOME_ADDRESS,
  });

  if (user.role === UserRole.RIDER) {
    await RiderProfileEntity.update({ userId }, { addressId: address.id });
  }
  return address;
}
