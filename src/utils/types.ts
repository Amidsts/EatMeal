import { UserRole, UserStatus } from "controllers/users/types_users";
import { Request } from "express";

export interface IRequest extends Request, IToken {
  role?: UserRole
  status?: UserStatus;
}

export interface IToken {
  userId: string;
  exp?: number
  sessionId?: string;
}

export enum Country {
  NG = "NG",
}

export enum Provider {
  PAYSTACK = "paystack",
}

export enum Currency {
  NGN = "NGN",
}

export const CurrencyForCountry: Record<Country, Currency> = {
  [Country.NG]: Currency.NGN,
};

export const CountryForCurrency: Record<Currency, Country> = {
  [Currency.NGN]: Country.NG,
};

export const TimezoneForCountry: Record<Country, string> = {
  [Country.NG]: "Africa/Lagos",
};

export interface PaginateParams {
  page?: number;
  per_page?: number;
  sort?: { [key: string]: -1 | 1 };
}

export interface PaginateResultMeta {
  totalPages: number;
  prevPage: number | null;
  currentPage: number;
  nextPage: number | null;
  totalData: number;
}

export interface PaginateResult {
  sort: { [key: string]: -1 | 1 };
  skip: number;
  limit: number;
  meta: (count: number) => PaginateResultMeta;
}
