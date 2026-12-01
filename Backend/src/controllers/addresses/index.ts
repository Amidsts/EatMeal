import { RouteError } from "configs/errors";
import { AppDataSource } from "models/datasource";
import { AddressEntity } from "models/address/address.entity";
import { toGeoPoint } from "models/address/address.types";
import { CustomerProfileEntity } from "models/customerProfile/customer_profile.entity";
import { EntityManager, IsNull } from "typeorm";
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

async function lockProfile(manager: EntityManager, userId: string) {
  const profile = await manager
    .getRepository(CustomerProfileEntity)
    .createQueryBuilder("profile")
    .setLock("pessimistic_write")
    .where("profile.user_id = :userId", { userId })
    .getOne();
  if (!profile) {
    throw new RouteError({ message: errors.ONBOARDING_PROFILE_NOT_FOUND }, 404);
  }
  return profile;
}

function withDefaultFlag(addresses: AddressEntity[], defaultAddressId: string | null) {
  return addresses.map((address) => ({
    ...address,
    isDefault: address.id === defaultAddressId,
  }));
}

export async function listAddresses(userId: string) {
  const [profile, addresses] = await Promise.all([
    CustomerProfileEntity.findOneBy({ userId }),
    AddressEntity.find({
      where: { userId, deletedAt: IsNull() },
      order: { createdAt: "ASC" },
    }),
  ]);
  return withDefaultFlag(addresses, profile?.defaultAddressId ?? null);
}

export async function getAddress(userId: string, addressId: string) {
  const [profile, address] = await Promise.all([
    CustomerProfileEntity.findOneBy({ userId }),
    AddressEntity.findOneBy({ id: addressId, userId, deletedAt: IsNull() }),
  ]);
  if (!address) throw addressNotFound();
  return withDefaultFlag([address], profile?.defaultAddressId ?? null)[0];
}

export async function createAddress(userId: string, input: AddressInput) {
  logger.info("create address request", { userId });
  await assertInServiceArea(input.latitude, input.longitude);

  const address = await AppDataSource.transaction(async (manager) => {
    const profile = await lockProfile(manager, userId);
    const address = await manager
      .getRepository(AddressEntity)
      .save({ ...toColumns(input), userId });

    if (!profile.defaultAddressId) {
      await manager
        .getRepository(CustomerProfileEntity)
        .update({ userId }, { defaultAddressId: address.id });
    }
    return address;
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

  await AppDataSource.transaction(async (manager) => {
    const profile = await lockProfile(manager, userId);
    const repo = manager.getRepository(AddressEntity);

    const result = await repo.update(
      { id: addressId, userId, deletedAt: IsNull() },
      { deletedAt: new Date() },
    );
    if (result.affected !== 1) throw addressNotFound();

    if (profile.defaultAddressId !== addressId) return;

    const next = await repo
      .createQueryBuilder("address")
      .where("address.user_id = :userId", { userId })
      .andWhere("address.deleted_at IS NULL")
      .andWhere("address.id <> :addressId", { addressId })
      .orderBy("address.last_used_at", "DESC", "NULLS LAST")
      .addOrderBy("address.created_at", "DESC")
      .getOne();

    await manager
      .getRepository(CustomerProfileEntity)
      .update({ userId }, { defaultAddressId: next?.id ?? null });
  });
}

export async function setDefaultAddress(userId: string, addressId: string) {
  logger.info("set default address request", { userId, addressId });

  await AppDataSource.transaction(async (manager) => {
    await lockProfile(manager, userId);
    const exists = await manager.getRepository(AddressEntity).exists({
      where: { id: addressId, userId, deletedAt: IsNull() },
    });
    if (!exists) throw addressNotFound();

    await manager
      .getRepository(CustomerProfileEntity)
      .update({ userId }, { defaultAddressId: addressId });
  });

  return getAddress(userId, addressId);
}
