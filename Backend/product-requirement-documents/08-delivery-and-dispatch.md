# PRD — Delivery & Dispatch

| | |
| --- | --- |
| Product area | Rider availability, rider matching (offers), pickup, delivery completion |
| Status | Built — Milestone 1 (core delivery leg) |
| Source | `controllers/delivery`, `routes/v1/rider`, `workers/delivery.ts`, `models/{delivery,deliveryOffer,riderAvailability,outbox}`, `spec-document/delivery.md` |
| Last updated | 2026-10-20 |

## 1. Problem Statement

Home cooks can't deliver and cook at the same time, and customers expect food at their door. Coordinating riders by phone means slow pickups, riders who never show, and no record of who had the food when. Payment to the cook and rider also needs a trustworthy "delivered" moment.

**Solution from the user's perspective:**
- *Cook:* I mark the order ready and a nearby rider is found automatically.
- *Rider:* When I'm online I get delivery offers near me; I accept one, go to the cook, pick up, deliver, and get paid.
- *Customer:* My order moves to "out for delivery" and then "delivered".

## 2. Target Users

| Persona | Need | Current workaround |
| --- | --- | --- |
| Rider (primary) | Nearby jobs, clear steps, automatic pay | Dispatch WhatsApp groups |
| Cook (primary) | Fast pickup once food is ready | Calling riders they know |
| Customer | Food delivered; visibility of progress | Calling the cook |
| Ops (secondary) | Alerts when dispatch or delivery gets stuck | None |

**User stories**

- As a rider, I want to go online/offline and share my location, so that I only get offers when I'm working.
- As a rider, I want to see my current offer (pickup area and fee) and accept or decline it within a short time, so that I choose jobs.
- As a rider, I want an accepted job to be mine alone, so that two riders don't race to the same cook.
- As a rider, I want to mark arrived at cook, picked up and delivered, so that everyone knows where the food is.
- As a rider, I want my fee credited when I complete a delivery, so that I'm paid automatically.
- As a cook, I want marking ready to trigger rider search, so that food isn't left waiting.
- As a cook/customer, I never want the order offered to myself as rider, so that there's no conflict of interest.
- As a customer, I want live tracking. *(Planned — Milestone 3)*

## 3. Goals & Success Metrics

| Goal | Metric | Baseline → Target | By when |
| --- | --- | --- | --- |
| Fast dispatch | Median ready → rider accepted | No baseline → < 5 min | GA + 60 days |
| Dispatch coverage | % of ready orders that find a rider within 5 cycles | No baseline → ≥ 95% | GA + 60 days |
| Reliable handoff | % of picked-up deliveries completed | No baseline → ≥ 98% | GA + 90 days |
| Offer acceptance | Accepted / offered | No baseline → ≥ 40% | GA + 90 days |

**Guardrails:** no delivery assigned to two riders (0); no rider holding two active deliveries (0); critical alerts triaged within 15 min.

## 4. Scope & Non-Goals

**In scope (M1)**
- [x] Rider availability toggle with polled location
- [x] Delivery record created at payment; dispatch starts when cook marks ready
- [x] Nearest-rider offer loop: 3 → 6 → 10 km, 25 s offer TTL, 60 s backoff, 5 cycles, then alert
- [x] Race-proof accept; decline; offer expiry; recovery sweeps
- [x] Rider steps: at cook → picked up → complete (completion settles money, PRD 7)
- [x] Conflict-of-interest exclusion; offer shows only pickup coords and fee
- [x] Outbox + relay for dispatch and completion events
- [ ] Rider "failed delivery" action (specified; no route exposed)

**Out of scope**
- [ ] Push offers to riders (offers are polled via `GET /rider/offers/current`) — **later** (M3)
- [ ] Live customer tracking (SSE), Redis GEO — **later** (M3)
- [ ] Vanished-rider watchdog, reassignment, admin endpoints — **later** (M3/M4)
- [ ] Redelivery, disputes, failed-handoff refund policy — **later** (M2/M4)
- [ ] Batching several orders per rider / multi-cook routes — **later**
- [ ] Location proof (geofence) before completion — **later**

## 5. User Stories (journeys)

**J1 — Happy path.** Cook marks ready → offer to nearest online free rider → rider accepts within 25 s → `ASSIGNED` → at cook → picked up (order `COMMUTING`) → complete (order `DELIVERED`, money split).

**J2 — Declines/expiry.** Rider declines or ignores → next nearest rider; already-offered riders skipped this cycle.

**J3 — No rider.** Nobody within 10 km → retry every 60 s → after 5 empty cycles, back to pending dispatch with a critical alert; manual retry.

**J4 — Race.** Two taps / two riders accept simultaneously → exactly one wins; others get "offer already taken/resolved".

**J5 — Rider disappears after accept.** Not recovered automatically; only the cook cancelling the order resolves it (M1 limitation).

**Delivery status:** `PENDING_DISPATCH → OFFERING → ASSIGNED → AT_COOK → PICKED_UP → COMPLETED`; exits `FAILED` (from picked up), `CANCELLED` (pre-pickup, via cook cancel).

## 6. Functional Requirements

| ID | Requirement | Priority | Status | Acceptance criteria |
| --- | --- | --- | --- | --- |
| DEL-FR-1 | Rider sets online/offline with lat/lng; must have an earnings wallet | Must | Built | Given no rider wallet, Then going online is rejected. |
| DEL-FR-2 | One delivery per paid order | Must | Built | Given repeated payment processing, Then one delivery exists. |
| DEL-FR-3 | Cook "ready" starts dispatch | Must | Built | Given ready, Then delivery `OFFERING` and first offer issued promptly. |
| DEL-FR-4 | Offer the nearest eligible rider in widening radii | Must | Built | Given riders at 2 km and 5 km, Then the 2 km rider is offered first. Busy, offline, already-offered, cook and customer excluded. |
| DEL-FR-5 | One live offer per delivery; offer expires after TTL | Must | Built | Given no response in 25 s, Then offer `EXPIRED` and next rider offered. |
| DEL-FR-6 | Accept is race-proof and gives the rider exactly one active delivery | Must | Partial | Given two concurrent accepts, Then one `ASSIGNED`; a busy rider can't accept. **Gap:** updates are unconditional — not race-proof today (`delivery.md` D2). |
| DEL-FR-7 | Decline advances to the next rider | Must | Partial | Repeat decline is a no-op. **Gap:** decline can overwrite a resolved offer (D3). |
| DEL-FR-8 | Backoff and give-up after 5 cycles with critical alert | Must | Partial | Then delivery `PENDING_DISPATCH`, alert logged. **Gap:** backoff query parameter bug (D4). |
| DEL-FR-9 | Recovery sweeps repair lost queue jobs | Must | Built | Given a lost expiry job, Then the offer is expired within ~30–90 s. |
| DEL-FR-10 | Rider marks at-cook and picked-up in order; only assigned rider | Must | Partial | Given another rider, Then 404. Out-of-order step → 400. Picked up → order `COMMUTING`. **Gap:** picked-up updates the order by the wrong id, so the order never reaches `COMMUTING` and completion fails (D1). |
| DEL-FR-11 | Rider completes delivery → settlement, rider freed | Must | Built | Then delivery `COMPLETED`, order `DELIVERED`, earnings credited, rider can take new offers. |
| DEL-FR-12 | Offer view hides customer/cook identity and drop-off | Must | Built | Offer shows delivery id, status, pickup coords, fee only. |
| DEL-FR-13 | Rider reports failed handoff with a note | Should | Partial | Specified (`FAILED`, alert); **no route exposed**; no exit from `FAILED`. |
| DEL-FR-14 | Cook cancel before pickup cancels the delivery (terminal) | Must | Partial | Cancel is blocked once dispatch has begun; a `PENDING_DISPATCH` delivery is not marked cancelled (see PRD 5). |
| DEL-FR-15 | Push offers to rider devices | Should | Planned | Requires notifications (PRD 10). |
| DEL-FR-16 | Customer live tracking | Could | Planned | M3. |
| DEL-FR-17 | Reassign a silent assigned rider | Should | Planned | Watchdog or admin action. |

## 7. Non-functional Expectations

| Expectation | Why it matters to users |
| --- | --- |
| Accept response feels instant | Offers last 25 s |
| No double assignment under any race | Riders' time and trust |
| Every state change idempotent and retry-safe | Flaky mobile networks |
| Logs carry ids only, never PII | Privacy |
| Tunables in feature flags (TTL, radii, backoff, cycles, grace) | Ops can tune without deploy |

## 8. UX & Design

- No rider app screens yet. Needed: online toggle, offer card with countdown, accept/decline, step buttons (Arrived / Picked up / Delivered / Can't deliver), cook "Ready" button, customer status timeline, empty "no offers" state.

## 9. Assumptions, Dependencies & Constraints

| Item | Type | Owner |
| --- | --- | --- |
| A rider who picks up can complete (failure rare in M1) | Assumption | Product |
| Pickup/drop-off use profile locations, not typed address | Constraint | Engineering |
| Riders keep the app open to poll offers (no push) | Constraint | Product |
| BullMQ/Redis workers running | Dependency | Engineering |
| Unvalidated tuning defaults (25 s / 3-6-10 km / 60 s / 5 cycles) | Assumption | Ops |

## 10. Risks & Open Questions

| Risk / question | Owner | Status |
| --- | --- | --- |
| Rider can mark completed without delivering; money moves immediately | Product | Open, high |
| `FAILED` has no exit; customer money stranded | Product | Open |
| Rider closes app but stays "online" | Product | Open |
| Vanished rider after accept — acceptable for launch? | Product | Open |
| Drop-off is profile location, not the order's typed address | Product | Open |
| Structured failure/cancel reason codes? | Product | Open |

## 11. Release Plan

| Phase | Audience | Criteria | Date |
| --- | --- | --- | --- |
| Alpha | Internal riders/cooks (`pre-testing-checklist.md`) | DEL-FR-1…12 pass; migration generated; system wallets seeded | TBD |
| Beta | Small rider pool, one Lagos area | Fail route live; ops alert channel; tuning validated | TBD |
| GA | Launch areas | Push offers; refund for failed/no-rider; go/no-go: Product + Ops | TBD |
