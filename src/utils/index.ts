import { addItem, getItemByKey } from "configs/redis";
import {
  PaginateParams,
  PaginateResult,
  PaginateResultMeta,
} from "./types";
import { InternalError } from "configs/errors";
import { UserEntity } from "models/users/users.entity";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { generateToken } from "controllers/auth/util_auth";
import { randomUUID } from "crypto";
import appConfig from "configs";

export const handlePaginate = ({
  page,
  per_page,
  sort,
}: PaginateParams): PaginateResult => {
  let Page: number = page ? Number(page) : 1;
  let perPage: number = per_page ? Number(per_page) : 20;

  const meta = (count: number): PaginateResultMeta => {
    const totalPages: number = Math.ceil(count / perPage);
    const nextPage = Page + 1 <= totalPages ? Page + 1 : null;
    const prevPage = Page > 1 ? Page - 1 : null;

    return {
      totalPages,
      prevPage,
      currentPage: Page,
      nextPage,
      totalData: count,
    };
  };

  return {
    sort,
    skip: Page >= 1 ? (Page - 1) * perPage : 0,
    limit: perPage,
    meta,
  };
};

export async function acquireLock(key: string, value: string) {
  const existingValue = await getItemByKey(key);
  if (existingValue) {
    throw new InternalError("Lock is already acquired.");
  }

  await addItem(key, value, 10); // 10 seconds TTL
  return true;
}

export async function getUser(userId: string) {
  const user = await UserEntity.findByParams({ id: userId });
  if (!user) {
    const error = new InternalError("Account not found");
    throw error;
  }
  return user;
}

export async function prepareLoginToken(user: UserEntity) {
  const accessToken = generateToken({
    data: { userId: user.id, role: user.role },
  });

  const refreshToken = randomUUID();
  const expiresAt = new Date(Date.now() + appConfig.refreshTokenTtlDays * 24 * 60 * 60 * 1000);

  await RefreshTokenEntity.upsertToken(user.id, { refreshToken, expiresAt });

  return { accessToken}
  // return { accessToken, refreshToken };
}
