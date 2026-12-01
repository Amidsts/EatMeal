import { RouteError } from "configs/errors";
import { AddressEntity } from "models/address/address.entity";
import { toGeoPoint } from "models/address/address.types";
import { IsNull } from "typeorm";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { assertInServiceArea } from "./util_service_area";

export * from "./util_addresses";

const logger = createLogger(ModuleType.Controller, "ADDRESSES");

export type AddressInput = {
  label: string;
  line1: string;
  line2?: string | null;
  area: string;
  city: string;
  state: string;
  landmark?: string | null;
  latitude: number;
  longitude: number;
  contactPhone?: string | null;
  deliveryInstructions?: string | null;
};

function addressNotFound() {
  return new RouteError(errors.ADDRESS_NOT_FOUND, 404);
}

function toColumns(input: Partial<AddressInput>): Partial<AddressEntity> {
  const { latitude, longitude, ...rest } = input;
  return {
    ...rest,
    ...(latitude !== undefined && longitude !== undefined
      ? { location: toGeoPoint(latitude, longitude) }
      : {}),
  };
}

export async function listAddresses(userId: string) {
  return AddressEntity.find({
    where: { userId, deletedAt: IsNull() },
    order: { createdAt: "ASC" },
  });
}

export async function getAddress(userId: string, addressId: string) {
  const address = await AddressEntity.findOneBy({
    id: addressId,
    userId,
    deletedAt: IsNull(),
  });
  if (!address) throw addressNotFound();
  return address;
}

export async function createAddress(userId: string, input: AddressInput) {
  logger.info("create address request", { userId });
  await assertInServiceArea(input.latitude, input.longitude);

  const address = await AddressEntity.getRepository().save({
    ...toColumns(input),
    userId,
  });
  return getAddress(userId, address.id);
}

export async function updateAddress(
  userId: string,
  addressId: string,
  input: Partial<AddressInput>,
) {
  logger.info("update address request", { userId, addressId });
  if (input.latitude !== undefined && input.longitude !== undefined) {
    await assertInServiceArea(input.latitude, input.longitude);
  }

  const result = await AddressEntity.update(
    { id: addressId, userId, deletedAt: IsNull() },
    toColumns(input),
  );
  if (result.affected !== 1) throw addressNotFound();

  return getAddress(userId, addressId);
}

export async function deleteAddress(userId: string, addressId: string) {
  logger.info("delete address request", { userId, addressId });

  const result = await AddressEntity.update(
    { id: addressId, userId, deletedAt: IsNull() },
    { deletedAt: new Date() },
  );
  if (result.affected !== 1) throw addressNotFound();
}
