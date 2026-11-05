# Delivery System — Milestone 1 (Core Delivery Leg)

| | |
| --- | --- |
| Status | Built (M1) with significant drift from this design — see §2; fix list is the M1 hardening scope |
| PRD | `product-requirement-documents/08-delivery-and-dispatch.md`; settlement in `07-payment-escrow-settlement.md` |
| Code | `controllers/delivery/{index,dispatchCandidate,util_delivery,validation}.ts`, `controllers/orders` (preparing, cancel), `routes/v1/rider`, `routes/v1/orders` (prepare/ready), `workers/delivery.ts`, `workers/queues/deliveryQueue.ts`, `models/{delivery,deliveryOffer,riderAvailability,pendingBalance,outbox}` |
| Related | `order_payment.md` (creates the delivery), `order.md` (cook actions/cancel), `payment.md` (settlement legs), `cook_availability.md` |
| Testing setup | `Backend/pre-testing-checklist.md` |

### 1. Summary

Every paid order gets one `deliveries` row. Dispatch starts when the cook marks the order ready: a transactional outbox event starts a greedy nearest-rider offer loop (3 → 6 → 10 km, 25 s offers, 60 s backoff, 5 cycles) over polled rider positions. Accept is race-proof via conditional updates under a delivery row lock. The rider then moves the delivery `ASSIGNED → AT_COOK → PICKED_UP → COMPLETED`, and completion is the single money seam: one transaction moves escrow to cook, rider and platform revenue. `Delivery.status` is authoritative; `orders.status` is a projection. Trade-offs accepted for M1: polling instead of push, bounding-box + app-side distance instead of a geo index, and no refund/redelivery/reassignment paths (humans handle those).

#### 1.2 Goals & Non-Goals

**Goals**
- One delivery per paid order; one live offer per delivery; one active delivery per rider — all DB-enforced.
- Accept is safe under any concurrency: exactly one rider wins.
- Every lost queue write is repaired by a sweep within ~90 s.
- Completion settles money exactly once, atomically, or not at all.
- Riders see only what they need before accepting (pickup coordinates, fee).

**Non-goals (deferred — §7 roadmap)**
- Redis GEO / PostGIS for riders, live SSE tracking, push/socket offers (M3).
- Refund on `FAILED`/no-rider (M2; cook-cancel refund shipped — `refund.md`), reversal, reconciliation, cook payout release (M2).
- Redelivery, disputes, failed-handoff refund policy, admin reassign (M4).
- Multi-order batching per rider.

### 2. Background

**Assumptions (M1):** only the cook may cancel a `PAID` order; a rider who picked up can complete — `FAILED` exists but is not hardened. Downsides: unreachable customers / wrong addresses have no recourse; nothing distinguishes rider error from abuse; nothing stops a rider marking `COMPLETED` instead of `FAILED`; no redelivery.

**Codebase fit**
1. Layering: rider routes in `routes/v1/rider` (guard `ensureUserIsARider`); cook actions currently in `routes/v1/orders` behind `ensureUserIsACook` (target: `routes/v1/cook`).
2. Wallets: ESCROW and REVENUE system wallets must be seeded; COOK_EARNING/RIDER_EARNINGS are created by `POST /v1/wallet`. A cook needs one to mark ready, a rider to go online; completion fails closed if any of the four is missing.
3. Money: `numeric(100,6)` as string, exact BigInt arithmetic (`utils/money.ts`).
4. Locations: pickup/drop-off snapshot the cook's/customer's **profile** location at payment; the free-text `orders.delivery_address` is not geocoded. Nullable — missing pickup makes dispatch back off and alert.
5. Rider location: `rider_availability`, set via `POST /v1/rider/availability`.
6. Notifications: worker disabled; riders learn of offers only via `GET /v1/rider/offers/current`.
7. Tunables are feature flags: `OFFER_TTL_SECONDS` (25), `DISPATCH_RADII_METERS` ([3000, 6000, 10000]), `DISPATCH_BACKOFF_MS` (60000), `MAX_DISPATCH_CYCLES` (5), `STALE_OFFER_GRACE_SECONDS` (30), `METERS_PER_DEGREE_LAT` (111320).

**Current state vs design (verified 2026-10-20)**

| # | Issue | Evidence | Severity |
| --- | --- | --- | --- |
| D1 | **`markPickedUp` updates the order by `id: deliveryId`** instead of the delivery's `orderId`, so it never matches and throws — after the delivery has already moved to `PICKED_UP` (not in a transaction). Order stays `AWAITING_PICKUP`, and completion then fails because the order isn't `COMMUTING`. **The happy path cannot complete.** | `controllers/delivery/index.ts` `markPickedUp` | Critical |
| D2 | **Accept is not race-proof.** The three updates are unconditional by id (no `outcome='PENDING' AND expires_at > now()`, no `active_delivery_id IS NULL`, no `status='OFFERING'`), no row lock, and results are checked with `!result` (an `UpdateResult` is always truthy). Two riders can both be "assigned"; a busy rider can take a second delivery; an expired offer can be accepted. | `acceptOffer` | Critical |
| D3 | Decline is unconditional (can overwrite an `ACCEPTED`/`EXPIRED` offer). | `declineOffer` | High |
| D4 | Backoff query binds `:deliverieId` but passes `deliveryId` — the `NOT EXISTS` subquery parameter is unbound → query error (or wrong match), so backoff/give-up never applies. | `backOffDispatchOffer` | High |
| D5 | Fixed — `markOrderReady` now updates `WHERE status='PENDING_DISPATCH'`. | `markOrderReady` | — |
| D6 | Completion creates the journal and outbox row with `JournalEntity.save` / `OutboxEntity.save` (global connection, outside the transaction) and checks `!updatedDelivery` (always truthy). A rollback leaves orphan journal/outbox rows; a concurrent double-complete isn't stopped by the delivery update. | `completeDelivery` | High |
| D7 | `getCurrentOffer` returns the whole delivery row (customer id, cook id, drop-off coordinates) — violates the privacy rule. | `getCurrentOffer` | Medium |
| D8 | `updateRiderAvailability` uses `save({riderId, …})` with no id → INSERT each time → `UNIQUE(rider_id)` violation on the second toggle; `last_ping_at` (NOT NULL) never set. Verify. | `updateRiderAvailability` | High (verify) |
| D9 | `markPickedUp` allows `ASSIGNED → PICKED_UP` (skipping `AT_COOK`). | `from: [AT_COOK, ASSIGNED]` | Low (decide) |
| D10 | No `fail` route; `FAILED` unreachable. | `routes/v1/rider` | Medium |
| D11 | Offer-expiry job enqueued **after** the offer insert (design: before), so a crash between leaves an offer with no expiry job (the sweep still recovers it). | `dispatchNextOffer` | Low |
| D12 | Fixed — cook cancel moves the delivery `PENDING_DISPATCH → CANCELLED` in the same transaction as the refund (see `refund.md`, `order.md` O4). | `cancelOrder` | — |
| D13 | `relayOutboxEvents` re-publishes all `PENDING` rows every 10 s with no age filter or batch limit. | `relayOutboxEvents` | Low |

### 3. Requirements & Constraints

**Functional:** PRD 8 — DEL-FR-1…17; PRD 7 — PAY-FR-6…9.

**Non-functional**

| Concern | Target |
| --- | --- |
| Accept latency | p95 < 300 ms (offers live 25 s) |
| First offer after ready | < 2 s (fast path), < 12 s (relay backstop) |
| Recovery of lost queue writes | ≤ 90 s (sweep every 30 s) |
| Completion | p95 < 800 ms, single transaction |
| Double assignment / double settlement | 0 |
| Job retries | 5 attempts, exponential from 2 s; all handlers re-entrant |
| Logs | Ids only, no PII; `critical:` prefix = ops alert |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  K[Cook] -->|ready| CR[markOrderReady]
  CR -->|tx: delivery OFFERING + order AWAITING_PICKUP + outbox row| PG[(Postgres)]
  CR -->|after commit| Q[Delivery queue]
  RL[relay every 10s] -->|PENDING outbox| Q
  Q --> DS[dispatchNextOffer]
  DS -->|candidates| RA[(rider_availability)]
  DS -->|insert offer + expiry job| PG
  R[Rider] -->|poll current offer| API[rider routes]
  R -->|accept / decline / at-cook / picked-up / fail / complete| API
  API --> PG
  SW[sweep every 30s] --> PG
  SW --> Q
  API -->|completion tx| LEDGER[ledger: escrow → cook / rider / revenue]
```

| Component | Responsibility |
| --- | --- |
| Cook actions | preparing, ready (dispatch trigger), cancel (`order.md`) |
| Outbox + relay | Durable hand-off of `DELIVERY_READY_FOR_DISPATCH` / `DELIVERY_COMPLETED` to the queue |
| `dispatchNextOffer` | One step of the offer loop: guard, find candidate, insert offer, or back off |
| `findCandidateRiders(q)` | Deep module: bounding-box SQL + exact distance + sort; swap for Redis GEO in M3 with the same signature |
| Offer protocol | accept, decline, expire |
| Rider transitions | at-cook, picked-up, fail, complete |
| Completion | The money seam |
| Recovery sweep | Expire stale offers, re-dispatch idle `OFFERING` deliveries |

Sync: all user actions. Async: offer loop, expiry, relay, sweep, completion side effects.

#### 5.2 Data model

```
deliveries
  id, order_id UNIQUE, cook_id, customer_id, assigned_rider_id NULL,
  status PENDING_DISPATCH | OFFERING | ASSIGNED | AT_COOK | PICKED_UP | COMPLETED | FAILED | CANCELLED,
  pickup_lat/lng, dropoff_lat/lng numeric(100,6) NULL, delivery_fee numeric(100,6),
  dispatch_cycle int default 0, note varchar(500) NULL (required for FAILED), completed_at, failed_at
  INDEX (assigned_rider_id, status)

delivery_offers
  id, delivery_id, rider_id, cycle, offered_at (DB now()), expires_at (DB now() + TTL),
  outcome PENDING | ACCEPTED | DECLINED | EXPIRED
  INDEX (delivery_id, outcome), INDEX (rider_id, outcome),
  UNIQUE (delivery_id) WHERE outcome = 'PENDING'          -- one live offer per delivery

rider_availability
  id, rider_id UNIQUE, online, last_ping_at, latitude/longitude numeric(100,6), active_delivery_id NULL
  INDEX (online, active_delivery_id)
  PROPOSED: UNIQUE (active_delivery_id) WHERE active_delivery_id IS NOT NULL   -- one rider per delivery

pending_balances   (see payment.md)  ESCROW_HOLD per order; COOK_EARNING_PENDING per delivery
outbox             id, event_type, payload {deliveryId, orderId}, status PENDING|PUBLISHED|FAILED, published_at
                   INDEX (status) WHERE status = 'PENDING'
```

Cook-cancellable delivery status: `PENDING_DISPATCH` only (shipped scope, `refund.md`). `OFFERING`, `ASSIGNED`, `AT_COOK` are not cancellable by the cook — once "ready" has been called, cancel is rejected until M2.

**Order ↔ delivery mapping**

| Trigger | Actor | Order | Delivery |
| --- | --- | --- | --- |
| Payment settles | customer | `PENDING → PAID` | created `PENDING_DISPATCH` |
| Start cooking | cook | `PAID → PREPARING` | — |
| Mark ready | cook | `PAID/PREPARING → AWAITING_PICKUP` | `PENDING_DISPATCH → OFFERING` (dispatch trigger) |
| Decline / expiry | rider / system | — | offer resolved; next candidate |
| No rider after 5 cycles | system | — (`AWAITING_PICKUP`) | `OFFERING → PENDING_DISPATCH`, critical alert |
| Accept | rider | `dispatcher_id` set | `OFFERING → ASSIGNED` |
| Arrive | rider | — | `ASSIGNED → AT_COOK` |
| Pick up | rider | `AWAITING_PICKUP → COMMUTING` | `AT_COOK → PICKED_UP` |
| Deliver | rider | `COMMUTING → DELIVERED` | `PICKED_UP → COMPLETED` — money moves |
| Fail handoff | rider | — (`COMMUTING`) | `PICKED_UP → FAILED` (terminal) |
| Cook cancel | cook | `→ CANCELLED`, refunded (`refund.md`) | `PENDING_DISPATCH` → `CANCELLED` (terminal); past that, cancel is rejected |

**Completion legs** (journal `DISBURSEMENT`, reason `delivery_disbursement`, `reference_id = delivery.id`):
```
ESCROW   −order.total
cook     +order.subTotal
rider    +order.deliveryFee
REVENUE  +order.serviceFee
```
Invariant checked first (`ESCROW_MISMATCH` otherwise): `subTotal + deliveryFee + serviceFee == total`; `ESCROW_HOLD` exists, `HELD`, `amount == total`.

#### 5.3 Interfaces / API

Guards: `validateJwtToken, requireAuth, requireCompleteProfile` + role guard. Actor always `req.userId`. Another user's resource → 404. Race-loss errors → 400 (no 409 in `HttpCode`).

| Method + path | Actor | Request | Success | Errors |
| --- | --- | --- | --- | --- |
| `POST /v1/orders/prepare/:orderId` (target `/v1/cook/orders/:id/preparing`) | cook | — | 200 order | 404, 400 |
| `POST /v1/orders/ready/:orderId` (target `/v1/cook/orders/:id/ready`) | cook | — | 200 order | 404, 400 not PAID/PREPARING, 400 no earning wallet / no delivery |
| `POST /v1/rider/availability` | rider | `{online, latitude, longitude}` | 200 availability | 400 no rider wallet |
| `GET /v1/rider/offers/current` | rider | — | 200 `{offer: {id, expiresAt}, delivery: {id, status, pickupLat, pickupLng, deliveryFee}}` or `{offer: null}` | — |
| `POST /v1/rider/offers/:offerId/accept` | rider | — | 200 delivery (with pickup/drop-off now revealed) | 404; 400 `OFFER_EXPIRED`, `OFFER_ALREADY_RESOLVED`, `RIDER_BUSY`, `OFFER_ALREADY_TAKEN` |
| `POST /v1/rider/offers/:offerId/decline` | rider | — | 200 | 404; 400 expired/resolved |
| `POST /v1/rider/deliveries/:deliveryId/at-cook` | rider | — | 200 delivery | 404; 400 `ILLEGAL_TRANSITION` |
| `POST /v1/rider/deliveries/:deliveryId/picked-up` | rider | — | 200 delivery | 404; 400 |
| `POST /v1/rider/deliveries/:deliveryId/fail` **new** | rider | `{note: 1–500 chars}` | 200 delivery | 404; 400 |
| `POST /v1/rider/deliveries/:deliveryId/complete` | rider | — | 200 delivery | 404; 400 not PICKED_UP, `ESCROW_MISMATCH`, wallet missing |

Repeat calls in the target state return the current resource (idempotent).

#### 5.4 Key flows

**Cook ready → first offer**

```mermaid
sequenceDiagram
  actor K as Cook
  participant C as markOrderReady
  participant DB as Postgres
  participant Q as Queue
  participant D as dispatchNextOffer
  K->>C: ready
  C->>C: order PAID/PREPARING + cook owns it; COOK_EARNING wallet exists
  C->>DB: BEGIN; lock delivery FOR UPDATE
  C->>DB: UPDATE deliveries SET OFFERING WHERE id AND status='PENDING_DISPATCH'
  C->>DB: UPDATE orders SET AWAITING_PICKUP WHERE id AND cook_id AND status IN (PAID, PREPARING)
  C->>DB: INSERT outbox DELIVERY_READY_FOR_DISPATCH
  C->>DB: COMMIT (a miss on either update → loser re-reads and returns the current order)
  C->>Q: add dispatch job (jobId = outbox.id, expectedCycle 0); mark outbox PUBLISHED
  Q->>D: run
  D->>DB: guard: OFFERING, cycle matches, no PENDING offer
  D->>DB: candidates 3 → 6 → 10 km excluding offered-this-cycle, cook, customer
  D->>Q: enqueue expiry (jobId expire-<offerId>, delay TTL + 1 s)
  D->>DB: lock delivery; re-check; INSERT offer (partial unique → no-op on race)
```

**Accept (race-proof — fixes D2)**: one transaction —
1. `SELECT … FROM deliveries WHERE id FOR UPDATE` (lock order: delivery, then order).
2. `UPDATE delivery_offers SET outcome='ACCEPTED' WHERE id AND rider_id AND outcome='PENDING' AND expires_at > now()` → miss: `OFFER_EXPIRED` / `OFFER_ALREADY_RESOLVED`.
3. `UPDATE rider_availability SET active_delivery_id = :d WHERE rider_id AND active_delivery_id IS NULL` → miss: `RIDER_BUSY`.
4. `UPDATE deliveries SET status='ASSIGNED', assigned_rider_id WHERE id AND status='OFFERING'` → miss: `OFFER_ALREADY_TAKEN`.
5. `UPDATE orders SET dispatcher_id = :rider WHERE id = delivery.order_id`.
Every check is `affected === 1`. Any miss rolls back everything.

**Decline (fixes D3):** `UPDATE … SET DECLINED WHERE id AND rider_id AND outcome='PENDING' AND expires_at > now()`; repeat decline no-op; then enqueue fast-path dispatch (`jobId declined-<offerId>`), failure only logged (expiry job advances anyway).

**Expiry:** conditional `PENDING → EXPIRED`; then advance only if this is still the delivery's latest offer, same cycle, delivery `OFFERING`.

**Backoff (fixes D4):** under the delivery lock, re-check `OFFERING`, same cycle, no `PENDING` offer → `dispatch_cycle + 1` → if `< MAX_DISPATCH_CYCLES` re-arm delayed dispatch (`jobId <deliveryId>-cycle-<n>`), else `PENDING_DISPATCH` + `critical: no rider after all cycles`. Manual retry: set `status='OFFERING', dispatch_cycle=0` together.

**Picked up (fixes D1):** one transaction — `UPDATE deliveries SET PICKED_UP WHERE id AND assigned_rider_id AND status='AT_COOK'` and `UPDATE orders SET COMMUTING WHERE id = delivery.order_id AND status='AWAITING_PICKUP'`; both must hit.

**Completion (fixes D6)**

```mermaid
sequenceDiagram
  actor R as Rider
  participant C as completeDelivery
  participant DB as Postgres
  participant Q as Queue
  R->>C: complete
  C->>DB: delivery for rider (404 / COMPLETED → return)
  C->>DB: resolve ESCROW, REVENUE, cook, rider wallets (missing → 400 + critical)
  C->>DB: BEGIN; lock delivery FOR UPDATE; re-check actor, COMPLETED (no-op), PICKED_UP
  C->>DB: load order + ESCROW_HOLD; invariant (ESCROW_MISMATCH → 400 + critical, stays PICKED_UP)
  C->>DB: postJournal(DISBURSEMENT, 4 legs) via manager
  C->>DB: INSERT COOK_EARNING_PENDING (HELD, subTotal)
  C->>DB: release ESCROW_HOLD WHERE status='HELD' (must hit)
  C->>DB: delivery PICKED_UP → COMPLETED (affected = 1), order COMMUTING → DELIVERED (affected = 1)
  C->>DB: free rider (active_delivery_id = NULL WHERE = delivery)
  C->>DB: INSERT outbox DELIVERY_COMPLETED via manager
  C->>DB: COMMIT
  C->>Q: publish outbox
```

**Recovery sweep (every 30 s, oldest first, per-row error handling):** expire `PENDING` offers > `STALE_OFFER_GRACE_SECONDS` past `expires_at` (DB clock) and advance; re-dispatch `OFFERING` deliveries with no live offer and no activity for 90 s.

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Two riders accept at once | Conditional updates under lock | One wins | Others 400 |
| Rider double-taps accept | Offer already `ACCEPTED` by caller | — | Return delivery |
| Outbox publish lost at crash | Row stays `PENDING` | Dispatch delayed | Relay within 10 s |
| Expiry/decline/backoff job lost | Stale offer / idle delivery | Loop stalls | Sweep within 30–90 s |
| No pickup location | Null pickup | No candidates | Back off, `critical: no pickup location` |
| No rider in 10 km for 5 cycles | Give-up branch | Order waits | `critical:` alert; manual reset |
| Rider vanishes after accept | — (no watchdog) | Stuck `ASSIGNED` | Cook cancel only (M1); watchdog M3 |
| Rider closes app while online | — | Offers wasted (25 s each) | Manual toggle in M1; stale `last_ping_at` filter (proposed: exclude pings > 5 min old) |
| Ledger failure mid-completion | Exception | Nothing persists | Delivery stays `PICKED_UP`; retry |
| `ESCROW_MISMATCH` | Invariant | Books incident | Not settled; critical alert |
| `FAILED` delivery | — | No API exit; escrow `HELD` | Ops; refund in M2 |
| Cook cancels at `PENDING_DISPATCH` | — | Delivery and order `CANCELLED`, refunded | `refund.md` |
| Queue jobs | — | — | 5 attempts, exponential backoff; idempotent handlers |

**Idempotency summary**

| Layer | Guard |
| --- | --- |
| Delivery creation | `UNIQUE(order_id)` + `ON CONFLICT DO NOTHING` |
| Escrow hold / cook earning | `UNIQUE(wallet_id, reference_id, reason)` |
| Ready / preparing / cancel | Conditional status updates; repeat returns current |
| One live offer | Partial unique index |
| Accept / decline / rider transitions | Conditional updates; repeat returns current |
| Dispatch jobs | No-op unless `OFFERING`, no live offer, expected cycle matches |
| Completion | `COMPLETED` short-circuit before and inside the lock |
| Outbox | `jobId = outbox.id`; `markPublished` conditional on `PENDING`; consumers idempotent |

**Concurrency rules:** every transition is a conditional `UPDATE … WHERE <expected state>` checked by `affected`; lock order `deliveries` then `orders` everywhere; meal rows in `mealId` order; balances only via atomic SQL; offer timestamps on DB clock; queue writes outside DB transactions (enqueue-before-row for expiry, after-commit + DB backstop otherwise).

### 6. Modules & test plan

| Module | Interface | Tests |
| --- | --- | --- |
| `findCandidateRiders` | `(MatchQuery) → CandidateRider[]` | Box + exact distance; exclusions; nearest first; latitude edge (cos clamp) (unit with in-memory rows, integration for SQL) |
| Offer state machine | `accept`, `decline`, `expire` | Concurrent accept → one winner; busy rider rejected; expired offer rejected; decline after accept rejected (integration) |
| `dispatchNextOffer` / backoff | `(deliveryId, expectedCycle)` | Guard no-ops; radius escalation; cycle advance; give-up at 5; stale job ignored (integration, fake queue) |
| Delivery transition policy | `(from, to, actor)` | Legal/illegal matrix incl. D9 decision (unit) |
| Completion | `completeDelivery` | Legs exact; invariant mismatch → nothing moves; injected failure at each step → full rollback; double complete → one settlement (integration) |
| Sweep | `sweepStalledDispatches` | Expires stale offers; re-dispatches idle deliveries; skips active ones (integration) |
| End-to-end | pay → ready → accept → at-cook → picked-up → complete | Balances: escrow 0, cook +sub, rider +fee, revenue +svc (integration) |

### 7. Open questions & roadmap

**Open questions**
1. `FAILED` has no exit: (a) cook-cancel from `FAILED`, (b) ops/admin action, or (c) manual DB for M1?
2. Cancel / failure / no-rider without refund: operational handling and customer messaging until M2.
3. 24 h cook-cancel rule needs `orders.delivery_date` (`cook_availability.md`).
4. Failed-attempt fee, redelivery window, dispute window (M2/M4).
5. Validate tuning defaults (25 s / 3-6-10 km / 5 cycles / 60 s / 30–90 s).
6. Vanished rider after accept — acceptable for launch, or add admin reassign in M1?
7. Location proof (geofence on `dropoff_*`) before `COMPLETED`; requires real drop-off coordinates.
8. Rider `online` as manual toggle — add stale-ping cutoff now?
9. Structured failure/cancel reason codes vs free text.
10. Allow `ASSIGNED → PICKED_UP` (skip at-cook)? (D9)

**Roadmap**
- **M2** — refund on `FAILED` delivery / no-rider-found (cook-cancel refund already shipped, `refund.md`), reversal, reconciliation, batched cook payout release (consumes `COOK_EARNING_PENDING`).
- **M3** — Redis GEO behind `findCandidateRiders`, SSE customer tracking, rider push/socket offers, vanished-rider watchdog, automatic online detection.
- **M4** — redelivery, failed-handoff refund policy, dispute monitoring, admin reassign/reverse.

### Glossary

- **Escrow hold** — `pending_balances` row: customer's paid funds held for an order pending delivery outcome.
- **Cook earning pending** — `pending_balances` row: cook's credited earning not yet eligible for payout.
- **Outbox** — table written in the same transaction as the state change it announces, relayed to BullMQ after commit.
- **Dispatch cycle** — one full 3 → 6 → 10 km pass; "already offered" exclusion is per cycle.
- **Completion** — the rider's "delivered" transition; the only trigger that moves escrow.

### Pre-requisites

`pre-testing-checklist.md`: migration with all indexes in §5.2, seeded ESCROW/REVENUE, test cook with COOK_EARNING wallet, test rider with RIDER_EARNINGS wallet, worker running. Fix D1, D2, D4, D8 before end-to-end testing.
