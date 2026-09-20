# EatMeal — Delivery System Specification

| | |
|---|---|
| **Status** | Draft for review |
| **Scope** | Delivery subsystem (dispatch, rider fleet, order→delivery lifecycle, completion & settlement, tracking, failure handling) |
| **Architecture** | Monolith — single deployable, single database, module-based |
| **Stack** | Node.js + TypeScript, Express, PostgreSQL (TypeORM) + PostGIS, Redis (ioredis) + Redis GEO, BullMQ, Joi (backend validation), JWT with refresh rotation |
| **Code style** | Functional, module-based. No classes/OOP. Explicit types at module boundaries. No `any`. Failure paths are first-class. |
| **Case study basis** | Chowdeck (order lifecycle, complete-on-delivery, geotag nearest-rider dispatch, 10-min/90-min failure policy, live tracking) |

---

## 1. Summary

The delivery system moves a paid, per-cook order from a cook's kitchen to a customer's door via a platform-assigned rider, and releases the escrowed funds when the rider marks the order delivered. It owns four responsibilities: **dispatch** (matching an order to a rider), **coordination** (keeping cook, rider, and customer in sync in real time), **completion** (the state transition that moves money), and **failure handling** (redelivery, disputes, reversals).

The design copies Chowdeck's proven mechanics — indirection between cook and rider, complete-on-delivery, geotagged nearest-rider dispatch — and adapts them to EatMeal's differences: a **monolith** (in-process domain events, not inter-service webhooks), a **closed-loop wallet with escrow**, and a **single-role user model** where one person can switch between being a customer, cook, or rider, but only holds one role at a time.

---

## 2. Goals and non-goals

### Goals
- Assign the right rider to a ready order quickly and fairly, with an offer/accept protocol that tolerates rider non-response.
- Keep cook, rider, and customer consistent through a single authoritative order state, projected to each role's app in real time.
- Release escrow correctly and atomically on completion: subtotal → cook, delivery fee → rider, service fee → platform.
- Handle the unhappy paths explicitly: rider non-response, cook late, customer unreachable, failed handoff, redelivery, dispute, reversal.(NOT A CONSIDERED IMPLEMENTATION YET)
- Be operable: observable dispatch decisions, reversible money movements, admin override.

### Non-goals (this document)
- Cart, checkout, and payment authorization (owned by order/payment modules; referenced only at boundaries).
- Rider onboarding/KYC UX (assumed: a user gains the `RIDER` role via Settings; the delivery system consumes an already-approved rider). (RIDER, COOK & CUSTOMER onboarding will be seperated in the future version. for now, a user can switch to other roles in settings)
- Route optimization beyond point-to-point (multi-stop batching is a later optimization, noted where relevant).
- The wallet ledger internals and withdrawal flows (owned by the wallet module; this doc specifies the *completion* event that credits it).

---

## 3. Context and constraints

**Monolith.** All roles use one application and one database. This is the single most important architectural fact for delivery: the cook, rider, and customer are **first-party users of the same system**, not external merchants. Chowdeck exposes an order lifecycle over *webhooks* because its vendors and riders are external. EatMeal does not need webhooks between its own modules — coordination is **in-process domain events**, and only the push to client apps (rider phone, customer phone, cook's phone) crosses the network. Copying Chowdeck's webhook topology internally would be cargo-culting; we take its *state machine*, not its *transport*.

**Single-role.** A user can only hold a single role. Someone cannot be a customer, cook and rider at the same time. The delivery system authorizes on the presence of the `RIDER` capability, and must never assume a user is always a rider.

**Per-cook order split.** A customer cart spanning two cooks becomes two orders, paid separately. **One delivery = one cook's order = one pickup → one dropoff.** A two-cook basket produces two deliveries and potentially two riders. Same-rider consolidation (Chowdeck's "add a vendor, same rider, no extra delivery fee") is explicitly out of scope for v1 and noted as a future optimization.

**Closed-loop wallet + escrow.** Customers fund a wallet (Paystack dedicated virtual account) and spend only the balance; they never cash out. Order payment moves `subtotal + deliveryFee + serviceFee` into escrow. On completion, escrow settles. This means EatMeal's failure paths **return funds within the closed system** (escrow → customer wallet) rather than reversing external card charges — simpler and faster than Chowdeck's refund-a-charge model.

**Asymmetric payout timing.** Cook is paid via **batched/scheduled** payout; rider via **instant on-demand** withdrawal. This asymmetry is deliberate (rider retention depends on fast pay — a core Chowdeck lesson) but it has a direct consequence for reversals, addressed in §9.4.

---

## 4. Actors and the single-app / different-experience model

| Role | In delivery, they… |
|---|---|
| `CUSTOMER` | Places the order, tracks the rider live, confirms nothing (completion is rider-driven), can request redelivery or raise a dispute within a window. |
| `COOK` | Prepares the pre-ordered item against reserved stock and marks it ready — which is the trigger that makes it dispatchable. |
| `RIDER` | Goes online, receives offers, accepts one, collects from the cook, and marks delivered — **the completion actor**. |
| `ADMIN` | Resolves disputes, reverses completions, reassigns stuck deliveries, manages rider standing. |

The app is one codebase; the *experience* diverges by the roles present on the authenticated user. The delivery API is a set of **role-scoped route groups** (`/rider/*`, `/cook/*`, customer order routes, `/admin/*`) behind a role-guard middleware. The same order entity is projected differently per role: a rider sees pickup address + navigation + earning; a customer sees rider location + ETA(Estimated Time of Arrival); a cook sees prep deadline + pickup countdown. **One state, many projections.**

---

## 5. Domain model

Delivery-relevant entities. Types are illustrative and expressed at module boundaries; internal representation may differ.

```typescript
export type DeliveryStatus =
  | "PENDING_DISPATCH"   // order payment SETTLED (stock reserved at order time); not yet offered
  | "OFFERING"           // offer loop running
  | "ASSIGNED"           // a rider accepted; en route to cook
  | "AT_COOK"            // rider arrived at cook, awaiting handover
  | "PICKED_UP"          // rider has the food, en route to customer
  | "ARRIVED"            // rider at customer location
  | "COMPLETED"          // rider marked delivered → money settled to pending balances
  | "FAILED"             // handoff failed (customer unreachable etc.)
  | "CANCELLED";         // cancelled pre-pickup

export interface Delivery {
  id: string;
  orderId: string;               // the per-cook order this delivery fulfils
  cookId: string;
  customerId: string;
  assignedRiderId: string | null;
  status: DeliveryStatus;
  pickup: GeoPoint;              // cook location (snapshot at creation)
  dropoff: GeoPoint;            // customer location (snapshot at creation)
  deliveryFee: number;           // location-based, computed at checkout
  createdAt: string;
  completedAt: string | null;
}

export interface GeoPoint { lng: number; lat: number; } // x=lng, y=lat (PostGIS convention)

export interface RiderAvailability {
  riderId: string;
  online: boolean;
  lastPingAt: string;
  location: GeoPoint;           // lives in Redis GEO, mirrored here only as last-known
  activeDeliveryId: string | null; // riders carry at most one active delivery in v1
}

export interface DeliveryOffer {
  id: string;
  deliveryId: string;
  riderId: string;
  offeredAt: string;
  expiresAt: string;            // offer TTL — non-response = decline
  outcome: "PENDING" | "ACCEPTED" | "DECLINED" | "EXPIRED";
}

export interface DeliveryAttempt {
  id: string;
  deliveryId: string;
  riderId: string;
  attemptedAt: string;
  outcome: "DELIVERED" | "CUSTOMER_UNREACHABLE" | "WRONG_ADDRESS" | "REFUSED";
  note: string | null;
}
```

**Note on `Delivery` vs `Order`.** The order module owns menu, pricing, and the customer-facing status. Delivery owns everything from *payment `SETTLED`* onward. They share an id relationship, and the order's customer-visible status is *derived* from delivery status (`PICKED_UP` → "On the way"), not stored twice. Single source of truth: the `Delivery.status` for the delivery leg.

---

## 6. Order → delivery lifecycle

The authoritative state machine. Divergences from Chowdeck are annotated.

```mermaid
stateDiagram-v2
    [*] --> PENDING_DISPATCH: order payment SETTLED
    PENDING_DISPATCH --> OFFERING: dispatch starts
    OFFERING --> OFFERING: offer expired → re-offer next candidate
    OFFERING --> ASSIGNED: a rider accepts
    OFFERING --> PENDING_DISPATCH: no riders in radius → back off + expand
    ASSIGNED --> AT_COOK: rider arrives at kitchen
    AT_COOK --> PICKED_UP: cook hands over (order marked ready)
    PICKED_UP --> ARRIVED: rider at customer
    ARRIVED --> COMPLETED: rider marks delivered ⚑ MONEY MOVES
    ARRIVED --> FAILED: customer unreachable (10-min rule)
    FAILED --> OFFERING: redelivery requested (≤90 min window)
    FAILED --> [*]: window expired → closed per policy
    ASSIGNED --> CANCELLED: cook cancels / rider drops (pre-pickup) → re-dispatch or refund
    COMPLETED --> [*]: settle after reversal window
    note right of COMPLETED
      Actor = RIDER. Credits land in PENDING balances.
      Cook: released to next batched payout.
      Rider: withdrawable (see §9.4 risk).
    end note
```

### 6.1 State/transition table

| From | To | Trigger | Actor | Side effect |
|---|---|---|---|---|
| — | `PENDING_DISPATCH` | Order payment `SETTLED` | System | Delivery row created |
| `PENDING_DISPATCH` | `OFFERING` | Dispatch triggered | System | Offer loop starts |
| `OFFERING` | `ASSIGNED` | Rider accepts offer | Rider | Rider's `activeDeliveryId` set; customer notified |
| `OFFERING` | `OFFERING` | Offer TTL expires | System | Next candidate offered |
| `OFFERING` | `PENDING_DISPATCH` | No candidates | System | Back off, expand radius, retry |
| `ASSIGNED` | `AT_COOK` | Rider geofence-enters cook | Rider/System | Cook prompted to hand over |
| `AT_COOK` | `PICKED_UP` | Cook marks ready / hands over | Cook | Customer status → "On the way" |
| `PICKED_UP` | `ARRIVED` | Rider geofence-enters dropoff | Rider/System | Customer notified rider arrived |
| `ARRIVED` | `COMPLETED` | Rider marks delivered | **Rider** | **Escrow settles** (see §11) |
| `ARRIVED` | `FAILED` | 10-min unreachable rule | Rider | Attempt logged; redelivery window opens |
| `FAILED` | `OFFERING` | Redelivery requested ≤90 min | Customer/Admin | Re-dispatch |
| `COMPLETED` | (reversed) | Dispute upheld in window | Admin | Clawback per §9.4 |

**Key divergence from Chowdeck:** we hold escrow rather than charging upfront, so `CANCELLED`/`FAILED` return funds from *our* escrow to the customer wallet — no external refund. Chowdeck's `awaiting_pickup`/`in_transit` naming is collapsed into `AT_COOK`/`PICKED_UP` for clarity; the semantics match.

---

## 7. Dispatch and matching engine

This is the component that "connects" cook and rider. The cook never selects a rider; the engine offers, and a rider accepts.

### 7.1 Matching: greedy-nearest within an expanding radius

**Decision:** greedy nearest-available-rider within a radius, expanding the radius on failure. **Not** batched optimization.

**Reasoning.** Chowdeck's own edge is geotagged nearest-courier-within-radius, and ~86% of its orders are short-haul — the regime where greedy nearest is near-optimal. Batched assignment (min-cost bipartite matching over a window of orders × riders) produces globally better matches only when there is real contention — many concurrent ready orders competing for few riders in one cell. Pre-launch EatMeal will not have that density.

**Tradeoff accepted:** greedy can make locally-good, globally-suboptimal choices (sending your one nearby rider on a long haul when a farther order would have suited them). We accept this until order/rider density in a single geofence makes contention measurable, at which point batching becomes a contained, swappable upgrade to the candidate-selection function — not a rewrite.

```typescript
export interface MatchQuery {
  pickupPoint: GeoPoint;
  radiusMeters: number;
  excludeRiderIds: string[];   // already-offered, or conflict-of-interest (rider == cook)
}

// Candidate riders, nearest first. Reads live positions from Redis GEO, not Postgres.
export type FindCandidates =
  (q: MatchQuery) => Promise<Array<{ riderId: string; distanceMeters: number }>>;
```

### 7.2 Offer/accept protocol (the part that's easy to underbuild)

Assignment is **offer → accept**, never silent assign. The loop:

1. Select the nearest eligible, idle, online rider not already offered.
2. Create a `DeliveryOffer` with a short TTL (e.g. 20–30s) and push it to that rider's device.
3. On **accept** → transition `ASSIGNED`, cancel the loop (idempotency below).
4. On **decline** or **TTL expiry** → mark the offer, offer the next candidate.
5. On **candidate list exhausted** → expand radius; after N expansions → back off to `PENDING_DISPATCH`, re-arm shortly, and after a hard cap raise an **ops alert** (a ready order with no rider is a kitchen-heat and customer-trust problem).

**Failure paths that must be handled:**
- *Late accept after TTL.* A slow "accept" arriving after the offer expired must be rejected — the delivery may already be `ASSIGNED` to someone else. Guard on offer `outcome === "PENDING"` **and** delivery `status === "OFFERING"` inside a row lock.
- *Double accept race.* Two riders accept near-simultaneously (offer overlap during a re-offer). The first to win the row lock gets it; the second gets a clean "offer no longer available."
- *Accepted-then-vanished rider.* Rider accepts, then goes offline/idle without moving. A watchdog (no location progress toward cook within T minutes) reclaims the delivery back to `OFFERING` and flags the rider.

```typescript
export type AcceptOfferError =
  | { kind: "OFFER_NOT_FOUND" }
  | { kind: "OFFER_EXPIRED" }
  | { kind: "ALREADY_TAKEN" }         // delivery no longer OFFERING
  | { kind: "RIDER_BUSY" };            // rider already has an active delivery

export type AcceptOffer =
  (offerId: string, riderId: string) => Promise<Result<{ deliveryId: string }, AcceptOfferError>>;
```

### 7.3 Conflict-of-interest and eligibility rules

A rider **must not** be offered a delivery for an order they cooked, or (v1) any order while they already hold an active delivery. Eligibility filter: `online && idle && riderId !== order.cookId && !alreadyOffered && riderId !== order.customerId`.

---

## 8. Real-time coordination

Three transports, chosen by audience — adapted to the monolith.

| Path | Transport | Why |
|---|---|---|
| Module → module (order/dispatch/wallet) | **In-process domain events** | Same process, same DB. No network, no webhooks. |
| Money-path & side-effecting events | **BullMQ (Redis) via transactional outbox** | Reliable, retryable, idempotent. See below. |
| Platform → rider app | **Push notification + persistent socket** while a delivery is active | Instant offers; upstream location stream. |
| Platform → customer app | **SSE** (server→client only) | Live tracking is one-directional; SSE is simpler than WebSockets and auto-reconnects. |

### 8.1 The outbox, and why it matters with BullMQ

BullMQ is Redis-backed, so a job enqueue **cannot** share a transaction with a Postgres commit. That's the accepted cost of choosing BullMQ over pg-boss. To keep the money path safe, side-effecting events are written to an **`outbox` table inside the same DB transaction** as the state change, and a relay drains the outbox into the appropriate BullMQ queue.

- If the transaction commits, the event is guaranteed recorded and will be published.
- If it rolls back, the event was never written — no phantom "order completed" for a completion that didn't happen.
- Consumers are **idempotent** (keyed on event id) because at-least-once delivery means duplicates.

Queues, per the established architecture: separate BullMQ queues for `webhooks`, `payment`, `disbursement`, and delivery concerns (`dispatch`, `notifications`), each processed continuously.

### 8.2 Live tracking

Rider location pings (every 3–5s while on an active delivery) are ingested to **Redis GEO** and fanned out to the assigned customer's SSE channel. Location is *not* written to Postgres per-ping — it is ephemeral, high-write, and disposable. A downsampled breadcrumb trail may be persisted post-completion for dispute evidence only.

---

## 9. Money and settlement

The completion transition is the seam where money moves. It must be **idempotent**, **atomic**, and it must **never mark COMPLETED unless the money actually moved.**

### 9.1 Escrow composition and split

At checkout, escrow holds `total = subtotal + deliveryFee + serviceFee`. On completion:

- `subtotal` → **cook** (pending balance)
- `deliveryFee` → **rider** (pending/withdrawable balance)
- `serviceFee` → **platform** revenue

Per the finalized model, the platform's take is the **service fee** (no commission skimmed off subtotal). *Alternative lever, noted not chosen:* a percentage commission on subtotal would raise margin at the cost of cook economics — revisit only if unit economics demand it.

### 9.2 The completion transaction

```typescript
export interface CompletionSplit {
  cookEarning: Money;      // = subtotal
  riderEarning: Money;     // = deliveryFee
  platformRevenue: Money;  // = serviceFee
  escrowDebit: Money;      // MUST equal the sum of the three
}

export type CompleteDeliveryError =
  | { kind: "DELIVERY_NOT_FOUND" }
  | { kind: "WRONG_ACTOR"; expected: "RIDER" }
  | { kind: "ILLEGAL_TRANSITION"; from: DeliveryStatus }
  | { kind: "ALREADY_COMPLETED" }                       // idempotent success
  | { kind: "ESCROW_MISMATCH"; held: Money; required: Money }
  | { kind: "LEDGER_WRITE_FAILED"; cause: string };

// Functional handler — no classes. Everything inside one DB transaction.
export async function completeDelivery(
  input: { deliveryId: string; actingRiderId: string },
  deps: CompleteDeliveryDeps,
): Promise<Result<{ status: "COMPLETED" }, CompleteDeliveryError>> {
  return deps.tx(async (t) => {
    const d = await t.deliveries.findForUpdate(input.deliveryId);   // row lock
    if (!d) return err({ kind: "DELIVERY_NOT_FOUND" });

    if (d.status === "COMPLETED") return ok({ status: "COMPLETED" }); // idempotent retry

    if (d.assignedRiderId !== input.actingRiderId)
      return err({ kind: "WRONG_ACTOR", expected: "RIDER" });        // only the assigned rider

    if (d.status !== "ARRIVED")
      return err({ kind: "ILLEGAL_TRANSITION", from: d.status });

    const split = await deps.computeSplit(d.orderId, t);
    if (d.escrowHeld !== split.escrowDebit)
      return err({ kind: "ESCROW_MISMATCH", held: d.escrowHeld, required: split.escrowDebit });

    try {
      await t.ledger.postMany([
        { account: `escrow:${d.orderId}`,             direction: "DEBIT",  amount: split.escrowDebit },
        { account: `wallet:cook:${d.cookId}:pending`, direction: "CREDIT", amount: split.cookEarning },
        { account: `wallet:rider:${d.assignedRiderId}`, direction: "CREDIT", amount: split.riderEarning },
        { account: `platform:revenue`,                direction: "CREDIT", amount: split.platformRevenue },
      ], { idempotencyKey: `complete:${d.id}` });
    } catch (e) {
      return err({ kind: "LEDGER_WRITE_FAILED", cause: String(e) }); // rollback → stays ARRIVED
    }

    await t.deliveries.update(d.id, {
      status: "COMPLETED",
      completedAt: nowIso(),
    });
    await t.outbox.write({ type: "DELIVERY_COMPLETED", deliveryId: d.id }); // drained to BullMQ post-commit
    return ok({ status: "COMPLETED" });
  });
}
```

The three load-bearing lines people skip: the **row lock** (`findForUpdate`) so concurrent retries can't both pass the guards, the **`ESCROW_MISMATCH` guard** (a completed order whose books don't balance is worse than a stuck one), and crediting the cook's **`:pending`** balance. The `DELIVERY_COMPLETED` event goes to the **outbox**, not directly to BullMQ, for the reasons in §8.1.

### 9.3 Payout after completion

- **Cook** — `subtotal` lands in pending balance, released on the **next scheduled batched payout** to the cook's external bank recipient. The batch cadence is itself the cook-side reversal window.
- **Rider** — `deliveryFee` is **instantly withdrawable** to the rider's external bank recipient.
- **Platform** — `serviceFee` accrues to revenue.

### 9.4 RISK — instant rider withdrawal defeats rider-side clawback

**This is the one place the completion model and the payout model are in tension, and it needs a conscious decision.**

The dispute/reversal window works by holding funds in *pending* until it closes. Cook funds honour that (batched payout). **Rider funds do not** — instant withdrawal means a rider can pull the delivery fee before any dispute is raised, leaving nothing to claw back.

**Decision: scope reversal protection to `subtotal` (cook) + `serviceFee` (platform-funded customer refund); the `deliveryFee` (rider) is never refundable.** Rider-fee clawback is best-effort only, with rider deactivation as the real deterrent — the delivery fee is the *small* leg and is bounded, and a rider gaming it is caught by dispute-rate monitoring and removed.

**Only `subtotal` and `serviceFee` are refundable to the customer on an upheld dispute; the rider's `deliveryFee` is explicitly excluded and is not clawed back or refunded from platform funds.** Accept explicitly that the platform absorbs occasional delivery-fee loss on fraudulent completions as a cost of the fast-payout advantage. Instrument rider dispute rates from launch.

---

## 10. Failure, disputes, and redelivery

Grounded in Chowdeck's published policy, with one deliberate softening.

### 10.1 Pre-dispatch cancellation (stock unavailable)
`CANCELLED` before any delivery exists (or at `PENDING_DISPATCH`) — e.g. the cook cannot fulfil the reserved stock after the order deadline. Escrow returns **in full** to the customer wallet. Unambiguous — no food was made.

### 10.2 No rider found
After radius expansion and retry cap, raise an **ops alert** and offer the customer a cancel-with-full-refund. Never leave a ready order silently unassigned.

### 10.3 Failed handoff (customer unreachable)
Chowdeck's rule: the rider attempts contact and waits **up to 10 minutes**; if the customer is unreachable, the rider leaves and (in Chowdeck's policy) the customer is **not** refunded, with **redelivery available for 90 minutes**. Implication for our escrow: the cook made the food, so the cook is still owed the subtotal; the rider is owed a failed-attempt fee; the customer bears the loss.

**Deliberate softening for a young platform:** adopt the *structure* (10-min wait, `FAILED` state, 90-min redelivery window, cook still paid) but **soften the refund rule early** — e.g. one no-fault refund per customer per rolling period — because a new platform enforcing a strict no-refund policy verbatim will bleed customers that Chowdeck can afford to lose. Tighten as trust and volume grow. *This is a business-policy decision surfaced for explicit sign-off, not a technical default.*

### 10.4 Wrong order delivered
Customer reports within the window with evidence → attempt pickup of wrong item + deliver correct, else refund. Owns an admin workflow; not automated in v1.

### 10.5 Dispute after completion
`COMPLETED` → admin review. If upheld, reverse per §9.4: reclaim `subtotal` from cook pending (available) + refund `serviceFee` from platform funds to the customer. The rider's `deliveryFee` is **not refunded** — it is excluded from the reversal by design; rider fee clawback is best-effort only, pursued outside the money movement (dispute-rate monitoring, deactivation), never as an automatic refund debit. Dispute-reporting window must be **≤ the cook payout cadence** so cook funds are still reversible when a dispute lands.

### 10.6 Rider abandons mid-delivery
Pre-pickup → reclaim to `OFFERING`, re-dispatch, flag rider. Post-pickup (rider has the food) → this is the worst case: escalate to ops immediately, dispatch a recovery, refund/redeliver customer, penalise rider. Rare but must have a runbook.

---

## 11. Module layout (in the monolith)

Functional modules, each a folder of pure-ish functions + a thin data-access layer. No classes.

```
src/
  modules/
    delivery/
      delivery.types.ts          # boundary types (Delivery, Offer, Attempt, errors)
      delivery.routes.ts         # express routers, role-scoped
      delivery.validation.ts     # Joi schemas
      dispatch.service.ts        # offer/accept loop orchestration
      matching.ts                # geo candidate selection (Redis GEO)
      completion.service.ts      # completeDelivery (the money seam)
      attempts.service.ts        # failed delivery, redelivery
      tracking.service.ts        # location ingest + SSE fan-out
      delivery.repository.ts     # TypeORM data access (functions, not repos-as-classes)
      delivery.events.ts         # event types + outbox writers
    riders/                      # availability, location, standing
    wallet/                      # ledger, balances, settlement, withdrawals (consumes DELIVERY_COMPLETED)
    orders/                      # order lifecycle (owns pre-dispatch states)
    payments/                    # escrow, Paystack
    notifications/               # push + SSE channels
  shared/
    result.ts                    # Result<T,E>, ok/err helpers
    db.ts                        # TypeORM datasource, tx helper
    redis.ts                     # ioredis clients (incl. GEO)
    queue.ts                     # BullMQ queues + outbox relay
    geo.ts                       # geofence, haversine, ETA helpers
  http/
    middleware/                  # auth (JWT + refresh rotation), role-guard, error mapper
```

Cross-module calls are **direct function imports** for synchronous reads and **domain events via the outbox** for side effects — no HTTP between modules. The wallet module *consumes* `DELIVERY_COMPLETED`; it does not reach into delivery's tables.

---

## 12. API surface (delivery-relevant, role-scoped)

| Method & path | Role | Purpose |
|---|---|---|
| `POST /rider/availability` | RIDER | Go online/offline |
| `POST /rider/location` | RIDER | Location ping (→ Redis GEO) |
| `GET  /rider/offers/current` | RIDER | Poll current offer (socket is primary; this is fallback) |
| `POST /rider/offers/:id/accept` | RIDER | Accept offer → `ASSIGNED` |
| `POST /rider/offers/:id/decline` | RIDER | Decline → next candidate |
| `POST /rider/deliveries/:id/picked-up` | RIDER | `AT_COOK` → `PICKED_UP` |
| `POST /rider/deliveries/:id/arrived` | RIDER | `PICKED_UP` → `ARRIVED` |
| `POST /rider/deliveries/:id/complete` | RIDER | `ARRIVED` → `COMPLETED` (money moves) |
| `POST /rider/deliveries/:id/fail` | RIDER | Log failed handoff → `FAILED` |
| `POST /cook/orders/:id/ready` | COOK | Hand over → `PICKED_UP` |
| `GET  /orders/:id/tracking` | CUSTOMER | SSE stream: rider location + status |
| `POST /orders/:id/redelivery` | CUSTOMER | Request redelivery (≤90 min) |
| `POST /orders/:id/dispute` | CUSTOMER | Raise a dispute |
| `POST /admin/deliveries/:id/reassign` | ADMIN | Manual re-dispatch |
| `POST /admin/deliveries/:id/reverse` | ADMIN | Reverse a completed delivery |

All state-changing rider/cook endpoints are **idempotent** and guarded by the assigned-actor + legal-transition checks shown in §9.2.

---

## 13. Data and infrastructure

**Split of spatial state:**
- **Redis GEO** — live rider positions (`GEOADD`/`GEOSEARCH`), keyed per city/zone. High-write, ephemeral, sub-ms radius queries. Never in Postgres per-ping.
- **PostGIS (Postgres)** — durable geometry: cook/customer coordinate snapshots, delivery-zone polygons, geofence boundaries. GiST-indexed.

**Indexes (Postgres):**
- `deliveries (status)` partial index on active states for the dispatcher's work queue.
- `deliveries (assignedRiderId, status)` for a rider's active delivery lookup.
- GiST on `pickup`/`dropoff` geometry.
- `delivery_offers (deliveryId, outcome)` for offer-loop state.

**Scale-ahead notes (given prior Postgres performance work):** `delivery_attempts` and any persisted location breadcrumbs are append-heavy and time-ordered → candidates for **BRIN indexes** and eventual **range partitioning by created_at**. Pre-aggregate rider earnings/dispute rates into snapshot tables rather than scanning the ledger live. PgBouncer in front of the pool as connection count grows.

**BullMQ queues:** `dispatch`, `notifications`, `payment`, `disbursement`, `webhooks` — each a continuously-processed worker; the outbox relay is the sole producer for money-path events.

---

## 14. Security and authorization

- **JWT with refresh-token rotation** (existing auth module). Delivery routes sit behind a **role-guard** middleware asserting the required capability from the user's role set.
- **Assigned-actor enforcement:** only `delivery.assignedRiderId` may progress or complete a delivery. The acting rider id comes from the **auth context, never the request body.**
- **Conflict-of-interest:** dispatch excludes `riderId === order.cookId`.
- **Money-move authorization:** completion and reversal are the highest-privilege transitions; reversal is admin-only and fully audit-logged.
- **PII minimisation in projections:** the rider sees the customer's address and a masked contact only while the delivery is active; the customer sees the rider's first name + live location, not full PII.

---

## 15. Observability

Treated as part of the system, not an afterthought.

- **Logs (structured):** every state transition with delivery id, actor, from→to, and latency. Every dispatch decision (candidates considered, chosen, radius, expansions) — dispatch is the system's brain and must be explainable after the fact.
- **Metrics:** time-to-assign, offer accept rate, offers-per-assignment, delivery duration, failure rate, dispute rate per rider/cook, escrow settled vs held.
- **Alerts:** ready order unassigned past threshold; escrow mismatch on completion (should be zero — any occurrence is a books-integrity incident); outbox relay lag; rider dispute-rate spike.
- **Money invariants (continuous reconciliation):** sum(escrow held) + sum(settled) must reconcile against payments in; ledger per completed delivery must net to zero. A background job asserts this and pages on drift.

---

## 16. Testing strategy

- **Unit:** the completion split math, eligibility/conflict filters, state-transition guards (every illegal transition returns its typed error).
- **Concurrency:** double-accept race, double-complete idempotency, late-accept-after-expiry — these are where money bugs live; test them with real row-lock contention, not mocks.
- **Property/invariant:** for any sequence of valid transitions, the ledger always nets to zero and escrow never goes negative.
- **Integration:** payment `SETTLED` → dispatch → offer → accept → pickup → complete → wallet credited, over a real Postgres + Redis.
- **Failure-path integration:** no-rider, customer-unreachable→redelivery, dispute→reversal, ledger-write-failure→delivery-stays-ARRIVED.
- **Load:** offer loop and Redis GEO under many concurrent online riders + ready orders in one zone.

---

## 17. Open decisions and risks

| # | Item | Status / recommendation |
|---|---|---|
| 1 | Strict vs softened no-refund on failed handoff (§10.3) | **Needs sign-off.** Recommend softened (one no-fault refund/period) at launch. |
| 2 | Instant rider withdrawal vs reversal window (§9.4) | **Decision:** protect cook subtotal + platform-funded service-fee refund only; rider delivery fee is never refunded; clawback best-effort. |
| 3 | Same-rider multi-cook consolidation | Out of scope v1; revisit as an efficiency/margin lever once volume justifies. |
| 4 | Batched vs greedy dispatch | Greedy now; batching is a contained swap of the candidate function when contention is measured. |
| 5 | Rider concurrent deliveries (>1 active) | v1 = one active delivery per rider. Multi-carry is a throughput upgrade for later. |

---

## 18. Phased build

1. **Milestone 1 — Core delivery leg.** Delivery entity + state machine, cook ready signal, manual/greedy dispatch, offer/accept, pickup→complete, the completion transaction crediting wallet pending balances. No tracking UI.
2. **Milestone 2 — Money-path hardening.** Outbox + BullMQ wiring, wallet settlement (cook batch / rider instant), reversal + dispute admin flow, reconciliation job.
3. **Milestone 3 — Real-time.** Redis GEO ingest, SSE customer tracking, rider socket + push offers.
4. **Milestone 4 — Failure maturity.** Redelivery flow, failed-handoff policy, watchdogs (vanished rider, unassigned order), dispute-rate monitoring, risk-scored withdrawal.

---

## Appendix — glossary

- **Escrow** — funds held by the platform from payment until delivery completion.
- **Completion** — the rider's "delivered" transition; the sole trigger that settles escrow.
- **Offer loop** — the sequential offer→accept protocol that assigns a rider.
- **Outbox** — a DB table written inside the completion transaction and relayed to BullMQ, guaranteeing events match committed state.
- **Pending vs available balance** — pending = credited-but-not-yet-withdrawable; the reversal runway.