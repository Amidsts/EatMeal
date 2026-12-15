// Africa/Lagos is UTC+1 all year (no DST), so a fixed offset is exact.
const LAGOS_OFFSET_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Calendar date (YYYY-MM-DD) in Lagos of an instant. */
export function lagosDateOf(instant: Date): string {
  return new Date(instant.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10);
}

/** The instant a Lagos calendar date (YYYY-MM-DD) begins: 23:00 UTC the day before. */
export function startOfLagosDate(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - LAGOS_OFFSET_MS);
}

/** Lagos calendar date `days` after `date` (negative goes back). */
export function addLagosDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}
