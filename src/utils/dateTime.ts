import moment from "moment-timezone";
import { Country, TimezoneForCountry } from "utils/types";

export function countryTimezone(country: string): string {
  const timezone = TimezoneForCountry[country.trim().toUpperCase() as Country];
  if (!timezone) {
    throw new Error(`no timezone configured for country ${country}`);
  }
  return timezone;
}

export const DATE_FORMAT = "YYYY-MM-DD";

export function startOfDate(date: string, timezone: string): Date {
  return moment.tz(date, DATE_FORMAT, true, timezone).toDate();
}

export const LOCAL_DATE_TIME_FORMAT = "YYYY-MM-DDTHH:mm";

export function localDateTime(value: string, timezone: string): Date {
  return moment.tz(value, LOCAL_DATE_TIME_FORMAT, true, timezone).toDate();
}
