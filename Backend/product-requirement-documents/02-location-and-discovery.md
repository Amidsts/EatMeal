# PRD — Location & Cook Discovery

| | |
| --- | --- |
| Product area | User location, geocoding, nearby-cook search |
| Status | Partial |
| Source | `controllers/locations`, `routes/v1/location`, `models/location`, `models/userLocations`, `spec-document/location.md`, `location-based-system.md` |
| Last updated | 2026-10-20 |

## 1. Problem Statement

Home-cooked food only works locally: a customer in Ikotun can't realistically order from a cook in Lekki. Without knowing where users and cooks are, customers scroll through cooks they can never order from, and delivery can't be planned or priced.

**Solution from the user's perspective:** I set my location once (GPS or typed address), and the app shows me cooks close to me. I can change my location when I move.

## 2. Target Users

| Persona | Need | Current workaround |
| --- | --- | --- |
| Customer (primary) | See only cooks who can reach them | Ask around / social media |
| Cook | Be found by nearby customers | Word of mouth |
| Rider (secondary) | Pickup/drop-off coordinates for routing | Phone calls for directions |

**User stories**

- As a customer, I want my location captured during sign-up, so that I immediately see nearby cooks.
- As a customer, I want to see cooks within a few kilometres, so that I only consider food I can get.
- As a customer, I want to type my address and pick a suggestion, so that I can set location without GPS. *(Planned)*
- As a customer, I want to use the map/current GPS position, so that I don't have to type. *(Planned, client-side)*
- As a customer, I want to change my saved location, so that discovery follows me when I move. *(Planned)*
- As a cook, I want my exact address hidden from customers, so that my privacy is protected.

## 3. Goals & Success Metrics

| Goal | Metric | Baseline → Target | By when |
| --- | --- | --- | --- |
| Relevant discovery | % of sessions with ≥ 1 nearby cook shown | No baseline → ≥ 80% in launch areas | GA + 60 days |
| Fast search | p95 nearby-cook response time | Unmeasured (full table scan) → < 300 ms | Before GA |
| Accurate location | % of profiles with valid city/state/country | Unmeasured → 100% | GA |

**Guardrails:** geocoding provider rate-limit errors < 1%; cook exact coordinates never exposed.

## 4. Scope & Non-Goals

**In scope**
- [x] Store location as lat/lng with reverse-geocoded city/state/country
- [x] Reverse geocode (coords → address)
- [x] Nearby cooks within a radius of the user
- [x] List known locations (`/locations/all`)
- [ ] Forward geocode (address → candidates)
- [ ] Update my saved location
- [ ] Configurable search radius
- [ ] Spatial index for search

**Out of scope**
- [ ] Nearby **meal** feed (only cooks today) — **later**, needs decision
- [ ] Distance-based delivery fee — **later** (flat ₦500 today; see PRD 5)
- [ ] Separate cook pickup address vs profile location — **later**, needs decision
- [ ] Live map tracking — **later** (Delivery Milestone 3)

## 5. User Stories (journeys)

**J1 — Set location at sign-up.** Profile completion submits lat/lng → server reverse-geocodes and saves.
- Unhappy: geocoder down → request fails with retryable message; nothing half-saved.

**J2 — Browse nearby cooks.** Open home → app requests cooks near my saved location (or supplied coords) → list ordered by distance.
- Empty: no cooks in radius → "No cooks near you yet" state.
- Unhappy: no saved location and no coords → clear prompt to set location.

**J3 — Change location (planned).** Settings → type address → pick candidate (or use GPS) → saved → discovery updates.
- Unhappy: address not found → "location not found", offer GPS or retry.

## 6. Functional Requirements

| ID | Requirement | Priority | Status | Acceptance criteria |
| --- | --- | --- | --- | --- |
| LOC-FR-1 | Save a user's location at profile completion | Must | Built | Given valid lat/lng, When I complete my profile, Then my location (with city/state/country) is stored. |
| LOC-FR-2 | Reverse geocode coordinates | Must | Built | Given lat/lng, Then the API returns a human-readable address. |
| LOC-FR-3 | Return my saved location | Must | Built | When I request `/locations/user`, Then I get my location. |
| LOC-FR-4 | Nearby cooks within a radius | Must | Partial | Given my location, Then I see cooks within the radius, each once, nearest first. **Gaps:** radius fixed at 5 km; a cook with N meals appears N times; `0` lat/lng treated as missing; no spatial index. |
| LOC-FR-5 | Fall back to saved location when coords not supplied | Must | Partial | Given no coords, Then my saved location is used; if none, a 400 with an actionable message (currently a server error). |
| LOC-FR-6 | Forward geocode a typed address | Must | Planned | Given "Ikotun, Alimosho", Then up to N candidates with coordinates are returned; nothing is saved. |
| LOC-FR-7 | Update my saved location | Must | Planned | When I submit new coords, Then my single location record is replaced; repeat calls are idempotent. |
| LOC-FR-8 | Client-chosen radius within a maximum | Should | Planned | Given `radius_km` ≤ max, Then search uses it; above max is rejected. |
| LOC-FR-9 | Hide cooks' exact coordinates and address from customers | Must | Built | Search results expose only city/state/country. |
| LOC-FR-10 | Only show cooks with orderable meals | Could | Planned | Given a cook with no stock or closed window, Then they are excluded (needs decision). |

## 7. Non-functional Expectations

| Expectation | Why it matters to users |
| --- | --- |
| Nearby search feels instant at city scale | Home screen depends on it |
| Location treated as PII (NDPR) | Users' home addresses are sensitive |
| Geocoder failures never produce guessed coordinates | A wrong pin means a failed delivery |
| Respect provider limits (Nominatim 1 req/s) | Avoid being blocked by the provider |

## 8. UX & Design

- No designs yet. Needed: location permission prompt + denial fallback, address autocomplete, map pin picker (TODO in `templates/note.md`), empty "no cooks near you", geocoder-unavailable error.

## 9. Assumptions, Dependencies & Constraints

| Item | Type | Owner |
| --- | --- | --- |
| Launch market is Nigeria (Lagos first) | Assumption | Product |
| PostGIS enabled on every database | Dependency | Engineering |
| Nominatim / OpenStreetMap (OpenCage stub exists) | Dependency | Engineering |
| `locations.csv` + `populateLocation` seed job | Dependency | Engineering |
| No migrations directory yet | Constraint | Engineering |

## 10. Risks & Open Questions

| Risk / question | Owner | Status |
| --- | --- | --- |
| Default radius: 5 km (code) or 10 km (concept note)? Max allowed? | Product | Open |
| Geocoding provider choice (Nominatim free vs paid) | Product / Eng | Open |
| Should reverse geocode stay unauthenticated (abuse of third-party quota)? | Engineering | Open |
| Nearby cooks only, or nearby meals feed? | Product | Open |
| Cook pickup address separate from profile location? | Product | Open |
| Coordinate rounding to 5 dp acceptable? | Engineering | Open |

## 11. Release Plan

| Phase | Audience | Criteria | Date |
| --- | --- | --- | --- |
| Alpha | Internal | LOC-FR-1…5 correct (dedupe, error type) | TBD |
| Beta | Lagos invitees | Spatial index live; LOC-FR-6/7 shipped | TBD |
| GA | Launch areas | p95 < 300 ms; radius decision made; go/no-go: Product | TBD |
