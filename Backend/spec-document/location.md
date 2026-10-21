# Location & Nearby Discovery

| | |
| --- | --- |
| Status | Partial — reverse geocode and nearby search built; forward geocode, location update, index and radius are proposed |
| PRD | `product-requirement-documents/02-location-and-discovery.md` |
| Code | `controllers/locations`, `routes/v1/location` (mounted at `/v1/locations`), `models/{location,userLocations}`, `configs/locationLibray/{openStreetMap,openCage}`, `jobs/one-off/populateLocation.ts` |
| Source note | `Backend/location-based-system.md` |

### 1. Summary

Every user and cook has one stored point (lat/lng) with reverse-geocoded city/state/country, captured at profile completion and (proposed) replaceable later via GPS or a typed address. Customers find cooks within a radius using PostGIS `ST_DWithin` over a GiST geography index, one row per cook, nearest first. The server never trusts client-supplied place names — it derives them from coordinates. Trade-off accepted: a shared `locations` cache of places deduped by rounded coordinates, instead of per-user copies, keeps geocoder calls (Nominatim, 1 req/s) low.

#### 1.2 Goals & Non-Goals

**Goals**
- Nearby-cook search p95 < 300 ms at 100k locations, using an index.
- One row per cook in results, ordered by distance, honouring a configurable radius.
- Users can set/replace their location by GPS or typed address.
- Cooks' exact coordinates and addresses never exposed to customers.

**Non-goals**
- Client permission prompts / `navigator.geolocation` / `expo-location` (client work).
- Distance-based delivery fee (`order.md`; flat ₦500 today).
- Geohash / bounding-box approaches (PostGIS already in use).
- Nearby **meal** feed (open question).
- Rider location (`delivery.md` — `rider_availability`).

### 2. Background

**What exists today**

| Concept-note step | Code | Gap |
| --- | --- | --- |
| Store lat/lng | `locations` + `user_locations`, set by `POST /v1/users/complete-profile` | No route to change it; `updateUserLocation` helper unused |
| Reverse geocode | `GET /v1/locations?lat&lng` (unauthenticated) → Nominatim → cached in `locations` | Unauthenticated proxy to a rate-limited provider |
| List places | `GET /v1/locations/all?page&per_page` (unauthenticated) | — |
| My location | `GET /v1/locations/user` (auth) | — |
| Forward geocode | none | New |
| Nearby search | `POST /v1/locations/cooks {lat?, lng?, count?}` (auth) → `getCooksByLocation` with `ST_DistanceSphere(...) <= 5000` | Radius hard-coded 5 km (concept note says 10 km); no spatial index → full scan; `lat \|\| location.latitude` treats `0` as missing; joins `meals` so a cook with N meals appears N times and `limit` counts duplicates; missing location raises `InternalError` (500) instead of 400 |
| Storage | `decimal` lat/lng, `UNIQUE(latitude, longitude)` | Exact-decimal uniqueness means near-identical fixes create new rows; no `UNIQUE(user_id)` on `user_locations` |

Nominatim can return no `city`, which violates the NOT NULL column.

### 3. Requirements & Constraints

**Functional:** PRD 2 — LOC-FR-1…10.

**Non-functional**

| Concern | Target |
| --- | --- |
| Nearby search | p95 < 300 ms with 100k `locations` rows, index-only distance filter |
| Geocoder calls | ≤ 1 req/s globally (Nominatim policy), identifying User-Agent, 5 s timeout |
| Geocode endpoints | Rate limit 10 req/min per user, 60 req/min per IP for the unauthenticated reverse endpoint (proposed) |
| Precision | Stored coordinates rounded to 5 dp (~1 m) |
| Privacy | Location is PII (NDPR); search results expose only city/state/country |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  C[Client] -->|GPS fix or typed text| API[locations routes]
  API -->|geocode / reverse| GC[configs/locationLibray - Nominatim]
  API --> PG[(locations, user_locations - PostGIS)]
  API -->|nearby| Q[getCooksByLocation - ST_DWithin + GiST]
  Q --> PG
```

| Component | Responsibility |
| --- | --- |
| Geocoder client | Forward (text → candidates) and reverse (coords → place), country-restricted, timeout, maps provider fields, fails on missing city |
| `locations` controller | Validate input, round coords, resolve-or-insert place, upsert the user's location, nearby search |
| `LocationEntity.getCooksByLocation` | The single geospatial query |

Everything synchronous; the geocoder call is the only external dependency.

#### 5.2 Data model

No new tables.

```
locations       id, latitude decimal, longitude decimal, country, state, city, address
                UNIQUE(latitude, longitude)
                PROPOSED: GiST index on the geography expression
user_locations  id, user_id, location_id → locations.id
                PROPOSED: UNIQUE(user_id)
```

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE INDEX idx_locations_geog ON locations USING GIST (
  (ST_SetSRID(ST_MakePoint(longitude::float8, latitude::float8), 4326)::geography)
);
```

The search must use the same expression with `ST_DWithin(<expr>, :point::geography, :radius_m)` so the index is used; `ST_DistanceSphere(...) <= r` cannot use it.

**Invariants:** `-90 ≤ latitude ≤ 90`, `-180 ≤ longitude ≤ 180`, non-null city/state/country; at most one `user_locations` row per user.

**Migration:** pre-check for duplicate `user_locations.user_id` rows and keep the newest before adding the unique constraint.

#### 5.3 Interfaces / API

| Method + path | Auth | Request | Success | Errors |
| --- | --- | --- | --- | --- |
| `GET /v1/locations` | none (open question) | `?lat&lng` | 200 place | 400, 503 geocoder |
| `GET /v1/locations/all` | none | `?page=1&per_page=20 (≤100)` | 200 places | 400 |
| `GET /v1/locations/user` | JWT + complete | — | 200 my place | 404 none |
| `GET /v1/locations/geocode` **new** | JWT + complete | `?q=` 3–200 chars | 200 `[{lat, lng, city, state, country, address}]` (≤ 5), nothing persisted | 400, 404 not found, 503 |
| `PUT /v1/locations/user` **new** | JWT + complete | `{lat, lng}` | 200 place | 400, 503 |
| `POST /v1/locations/cooks` | JWT + complete | `{lat?, lng?, count? (1–100), radius_km? (new, ≤ max)}`; lat/lng both or neither | 200 `[{cookId, name, profileImageUrl, city, state, country, distanceKm}]` | 400 no location / bad radius |

Both GPS and typed-address paths end in `PUT /v1/locations/user {lat, lng}`; the client geocodes first, shows the candidate, then submits coordinates.

#### 5.4 Key flows

**Set user location**

```mermaid
sequenceDiagram
  participant C as Client
  participant L as locations controller
  participant G as Geocoder
  participant DB as Postgres
  C->>L: PUT /locations/user {lat, lng}
  L->>L: validate ranges, round to 5 dp
  L->>DB: find location by (lat, lng)
  alt missing
    L->>G: reverse(lat, lng)
    G-->>L: city/state/country (fail if city missing)
    L->>DB: INSERT … ON CONFLICT DO NOTHING; re-select
  end
  L->>DB: INSERT user_locations … ON CONFLICT (user_id) DO UPDATE SET location_id
  L-->>C: place
```

**Nearby cooks**
1. Coordinates from body (`!== undefined`), else caller's stored location, else 400 `LOCATION_REQUIRED`.
2. `SELECT DISTINCT ON (u.id) … WHERE u.role = 'COOK' AND ST_DWithin(<expr>, :pt, :radius_m) AND EXISTS (SELECT 1 FROM meals m WHERE m.cook_id = u.id [AND orderable — open question]) ORDER BY u.id, distance` wrapped and re-ordered by distance, `LIMIT :count`.

**Forward geocode:** validate `q` → geocoder search restricted to `Country` enum values → map up to 5 candidates → return.

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Geocoder timeout / 5xx / 429 | Client error | Can't set location | 503 retryable; never guess coordinates; nothing written |
| No geocoder result | Empty response | — | 404 "location not found"; client offers GPS/manual |
| Missing `city` from provider | Mapper check | NOT NULL violation today | Treat as geocoder failure |
| Concurrent identical new coordinate | UNIQUE(lat, lng) | — | `orIgnore` + re-select |
| Duplicate `PUT /user` | — | — | Upsert on `user_id`, same result |
| Place inserted, user upsert fails | — | Orphan `locations` row | Harmless shared cache |
| Abuse of unauthenticated reverse geocode | Rate counters | Provider blocks us | Rate limit or require auth |
| User at lat 0 / lng 0 | — | Treated as missing today | `!== undefined` checks |

### 6. Modules & test plan

| Module | Tests |
| --- | --- |
| Coordinate normaliser | Range validation; rounding to 5 dp; dedupe equivalence (unit) |
| Geocoder mapper | Provider payload → place; missing city → error; country restriction (unit with fixtures) |
| `getCooksByLocation` | One row per cook; nearest first; radius honoured; uses index (`EXPLAIN` check) (integration with PostGIS) |
| `PUT /locations/user` | Idempotent upsert; concurrent identical requests (integration) |

### 7. Open questions

1. Geocoding provider: Nominatim (default here), OpenCage (stub exists), Google, Mapbox?
2. Default radius (5 km code vs 10 km note) and max client radius.
3. Rate limits for geocode endpoints; should reverse geocode require auth?
4. Is 5 dp rounding acceptable?
5. Nearby cooks only, or a nearby meals feed?
6. Require an orderable meal (stock > 0, open availability window) for a cook to appear?
7. Separate cook pickup location vs `user_locations` (`meals.pickup_address` is free text)?
8. Geocode Nigeria only or all `Country` values?

### Pre-requisites

- PostGIS on every database; first migration with the GiST index and `UNIQUE(user_id)`.
- Geocoder credentials if a paid provider is chosen.

### Implementation steps (after approval)

1. Migration: GiST index, `UNIQUE(user_id)`.
2. Rewrite `getCooksByLocation` (`ST_DWithin`, distinct per cook, distance order, radius param).
3. Fix `getCooks` (`!== undefined`, `RouteError` 400) and add `radius_km` to Joi.
4. Forward-geocode client + `GET /locations/geocode`.
5. `PUT /locations/user` (controller, Joi, route, upsert helper).
