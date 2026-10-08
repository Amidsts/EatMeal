# Location & Nearby Discovery

Source: `Backend/location-based-system.md` (concept note). This spec maps it onto what the codebase already does and defines the remaining work.

## 1. Scope

**In**

- Storing a user/cook location as `{lat, lng}` regardless of how it was obtained (GPS or typed address).
- **Forward geocoding** (text address → coordinates), new. Reverse geocoding (coords → address) already exists.
- Radius-based nearby-cook search, with a configurable radius and a geospatial index.
- Updating an existing user's/cook's location (new).

**Out**

- Client-side permission prompt / `navigator.geolocation` / `expo-location` (Web/Mobile, not started).
- Delivery-fee calculation from distance (`delivery.md`).
- Geohash and bounding-box approaches (rejected: PostGIS is already used by `getCooksByLocation`).
- Nearby _meal_ feed, unless approved under Open questions.

## 2. Current state (what already exists)

| Concept note step | Existing code                                                                                                     | Deviation / gap                                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Store lat/lng     | `locations` (`LocationEntity`), `user_locations` (`UserLocationEntity`); set at `POST /v1/users/complete-profile` | No endpoint to change location afterwards. `updateUserLocation` helper exists but is unused by any route.                         |
| Reverse geocode   | `GET /v1/location?lat&lng` → `formatLocationFromCoords` (Nominatim), caches result in `locations`                 | OK. Unauthenticated and calls a rate-limited third party (see 8).                                                                 |
| Forward geocode   | none                                                                                                              | New.                                                                                                                              |
| Nearby search     | `POST /v1/location/cooks` → `LocationEntity.getCooksByLocation` (`ST_DistanceSphere`)                             | Radius hard-coded 5000 m (concept note says 10 km). No spatial index, so it is a full scan. `lat                                  |     | location.latitude`treats`0`as missing. Joins`meals`, so a cook with N meals appears N times and `limit`counts duplicate rows. Filters`role = 'COOK'` only. |
| Storage type      | `latitude`/`longitude` are `decimal` columns, unique index on the pair                                            | Unique on exact decimals means near-identical GPS fixes each create a row. Rows are shared between users (dedup by exact coords). |

## 3. Entry points

| Endpoint                                                     | Auth                                       | Purpose                                                                                                 |
| ------------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `GET /v1/location?lat&lng`                                   | none (existing)                            | reverse geocode, unchanged                                                                              |
| `GET /v1/location/geocode?q=`                                | `validateJwtToken, requireAuth`            | **new**: text → `{lat, lng, city, state, country, address}`. Returns candidates only, does not persist. |
| `PUT /v1/location/user` `{lat, lng}`                         | `validateJwtToken, requireAuth`            | **new**: set/replace the caller's own location                                                          |
| `POST /v1/location/cooks` `{lat?, lng?, count?, radius_km?}` | `validateJwtToken, requireAuth` (existing) | nearby cooks; `radius_km` is new and optional                                                           |

Both paths (GPS, typed address) end in the same call: `PUT /v1/location/user {lat, lng}`. The client geocodes first, shows the candidate, then submits coordinates. The server never trusts a client-supplied `city/state/country`; it derives them by reverse geocoding the coordinates.

## 4. Data model

No new tables.

- `locations`: add a generated/expression GiST index for the distance query:
  `CREATE INDEX idx_locations_geog ON locations USING GIST ((ST_SetSRID(ST_MakePoint(longitude::float8, latitude::float8), 4326)::geography));`
  The query must be rewritten to `ST_DWithin(<same expression>, <point>::geography, :radius_m)` so the index is used (`ST_DistanceSphere(...) <= r` cannot use it).
- Prerequisite: `CREATE EXTENSION IF NOT EXISTS postgis` must be present in every environment. Existing code already assumes it, but there is no migration, and `src/migrations` does not exist yet in the repo.
- `user_locations`: one row per user is assumed but not enforced. Add `UNIQUE (user_id)` (needs a pre-check for duplicates in existing data before the migration).

Invariant: every `locations` row has `-90 ≤ latitude ≤ 90`, `-180 ≤ longitude ≤ 180`, and non-null city/state/country; every user has at most one `user_locations` row.

## 5. Flow

**A. Geocode (typed address)**

1. Validate `q` (string, trimmed, 3–200 chars).
2. Call the forward-geocoding client (`configs/locationLibray/`), restricted to the countries in `Country` enum (Nigeria first). Timeout 5 s.
3. Return up to N candidates; nothing is written.

**B. Set user location**

1. Validate lat/lng ranges.
2. Round to 5 decimal places (~1 m) so equivalent fixes dedupe against the unique index.
3. `LocationEntity.findByCoordinates`; if missing, reverse geocode and `insertData` (`.orIgnore()`, then re-select) so concurrent identical requests do not violate the unique index.
4. **Transaction:** upsert `user_locations` on `user_id` (`ON CONFLICT (user_id) DO UPDATE SET location_id`). Single statement, so the transaction boundary is that statement.
5. Return the location.

**C. Nearby cooks**

1. `lat`/`lng` are both given or both omitted (Joi `and`). Use `!== undefined`, not `||`.
2. If omitted, fall back to the caller's stored location; if none, `RouteError` 400 with a reusable message (the current `InternalError` is a client error, not a server fault).
3. `SELECT DISTINCT` cooks (one row per cook, ordered by distance ascending), `ST_DWithin` with `radius` metres, `LIMIT count`.
4. Only cooks with at least one meal, as today. See Open questions on whether the meal must also be currently orderable.

## 6. Authorization

- Location endpoints act only on `req.userId`; there is no `userId` in body or params, so there is no cross-user access path.
- Cook coordinates are exposed to customers only as `city/state/country` (as today); exact lat/lng and `pickup_address` are not returned by the search. Location is PII under NDPR (`requirements.md`).

## 7. Idempotency & concurrency

| Layer                     | Guard                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| Duplicate `PUT /user`     | Same input gives the same row; `user_locations.user_id` UNIQUE + `ON CONFLICT DO UPDATE` |
| Concurrent new coordinate | `locations (latitude, longitude)` UNIQUE + `orIgnore` then re-select                     |
| Read paths                | No writes, no lock needed                                                                |

No money, ledger, or wallet interaction.

## 8. Failure & reconciliation

- **Geocoder timeout / 5xx / 429:** Nominatim's policy is max 1 req/s with an identifying User-Agent. Return 503 with a retry-able message; never fall back to guessing coordinates. Reverse geocode failure in step B3 fails the request (nothing written). Callers can retry; there is no partial state.
- **Geocoder returns no result:** 404 "location not found"; client falls back to manual entry or GPS.
- **Partial write:** B3 creates a `locations` row and B4 fails. The orphan row is harmless (shared cache of places, reusable later).
- **Nominatim missing `city`** (the current mapper can return `undefined`, violating the NOT NULL `city` column): treat as a geocoder failure, do not insert nulls.
- **Rate limiting** of `GET /v1/location` (unauthenticated, proxies a third party) and the new geocode endpoint: see Open questions.

## 9. Status machine

None (no lifecycle).

## 10. Pre-requisites

- PostGIS enabled on all DBs; migration for the GiST index and `user_locations.user_id` unique constraint (generated by TypeORM, human-run, reviewed).
- Geocoder credentials/keys if a paid provider is chosen (`configs/locationLibray/openCage` is an existing stub).
- `src/migrations` directory does not exist in the repo; confirm how migrations are currently applied.

## 11. Open questions (human decisions, not to be invented)

1. **Geocoding provider:** Nominatim (free, 1 req/s, no bulk/commercial guarantees, already integrated for reverse), OpenCage (stub exists), Google, or Mapbox? Nominatim is the default in this spec.
2. **Default search radius:** concept note says 10 km, code uses 5 km. Which is it, and what is the maximum a client may request?
3. **Rate limits** for geocode endpoints: per-user and global.
4. **Coordinate precision:** is rounding to 5 dp acceptable, or should the original decimals be kept?
5. **Nearby scope:** cooks only (as now), or also a nearby _meals_ feed (concept note: "only those cooks' meals appear in the feed")? The latter changes the meals listing contract.
6. **Orderability:** should nearby cooks require an available meal (`remaining_orders > 0`, deadline not passed), or any meal?
7. **Cook address vs user location:** does a cook get a separate pickup location (`meals.pickup_address` is free text today) or share `user_locations`?
8. **Restrict geocoding to Nigeria** or all `Country` enum values?
9. **Should `GET /v1/location` (reverse geocode) require auth?**

## 12. Proposed implementation steps (after approval)

1. Migration: GiST index, `UNIQUE(user_id)` on `user_locations`.
2. Fix `getCooksByLocation`: `ST_DWithin`, DISTINCT/one row per cook, ordered by distance, radius param.
3. Fix `getCooks` (`!== undefined`, correct error type) and add `radius_km` to the Joi schema.
4. Forward-geocode client in `configs/locationLibray/` plus `GET /location/geocode`.
5. `PUT /location/user` (controller, Joi, route, upsert helper).
6. Update `databaseModels.md`, `requirements.md` checklist.
