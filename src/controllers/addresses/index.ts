import { RouteError } from "configs/errors";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { AppDataSource } from "models/datasource";
import { KycSteps, KycStepStatus } from "models/kyc/kyc.types";
import { KycStepEntity } from "models/kyc/kyc_step.entity";
import { UserRole } from "controllers/users/types_users";
import { getUser } from "controllers/auth/util_auth";
import { getArrayConfig } from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { createAddressParams } from "./types_addresses";

const logger = createLogger(ModuleType.Controller, "ADDRESSES");

export async function createDeliveryAddress(params: createAddressParams) {
  const country = await ensureSupportedCountry(params.country);
  const address = await AddressEntity.save({
    ...params,
    country,
    state: formatState(params.state),
    type: AddressType.DELIVERY_ADDRESS,
  });

  logger.info("customer address created", {
    userId: params.userId,
    addressId: address.id,
  });
  return address;
}

export async function createAddress(params: createAddressParams) {
  const country = await ensureSupportedCountry(params.country);
  //TODO: add maximum address constraint
  const { userId } = params;
  const user = await getUser(userId);
  const kycStep = await KycStepEntity.findOneBy({
    ownerId: userId,
    step: KycSteps.ADDRESS,
  });
  if (kycStep?.status === KycStepStatus.VERIFIED) {
    throw new RouteError(errors.ADDRESS_ALREADY_VERIFIED(user.role), 409);
  }

  const type =
    user.role === UserRole.COOK
      ? AddressType.KITCHEN_ADDRESS
      : AddressType.HOME_ADDRESS;
  try {
    return await AppDataSource.transaction(async (manager) => {
      const address = await manager
        .getRepository(AddressEntity)
        .save({
          ...params,
          type,
          country,
          state: formatState(params.state),
        });

      await manager.getRepository(KycStepEntity).save({
        ownerId: userId,
        step: KycSteps.ADDRESS,
        stepId: address.id,
        status: KycStepStatus.VERIFIED,
      });

      logger.info("kyc address created", { userId, addressId: address.id });
      return address;
    });
  } catch (error: any) {
    if (error?.code === "23505") {
      throw new RouteError(errors.ADDRESS_ALREADY_VERIFIED(user.role), 409);
    }
    throw error;
  }
}

async function ensureSupportedCountry(rawCountry: string): Promise<string> {
  const supportedCountries = await getArrayConfig<string>(
    ConfigKeys.ADDRESS_SUPPORTED_COUNTRIES,
    ["NG"],
  );
  const country = rawCountry.trim().toUpperCase();
  if (!supportedCountries.includes(country)) {
    logger.info("address country not supported", { country });
    throw new RouteError(errors.ADDRESS_NOT_SUPPORTED, 422);
  }
  return country;
}

function formatState(rawState: string): string {
  return rawState
    .trim()
    .replace(/\s+/g, " ")
    .replace(/ state$/i, "")
    .toLowerCase()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
