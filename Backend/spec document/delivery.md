# Delivery System — Milestone 1 (Core Delivery Leg)

## Document map

The sections below (§1–§15) group into eight parts:

- **Part A — Scope & framing (§1–§2).** What Milestone 1 covers vs. defers, and the seven codebase-fit decisions translating the original illustrative draft into this repo's actual conventions (wallets, money types, rider location, escrow tracking, outbox).
- **Part B — State model (§3–§4).** §3: the order↔delivery status mapping and trigger sequence. §4: the actual schema — `deliveries`, `delivery_offers`, `pending_balances`, `rider_availability`, `outbox`, and the four completion ledger legs.
- **Part C — Dispatch (§5).** Candidate selection, the offer/accept loop's TTL/radius/backoff mechanics, and the race-proof accept path — plus the acknowledged vanished-rider gap (§5.4).
- **Part D — The flow itself (§6).** Delivery creation at payment settlement, the cook-ready dispatch trigger, the rider progression table, and the completion transaction (§6.3) — the money-moving seam.
- **Part E — Failure paths (§7).** `FAILED` and cook-initiated order-cancel — and in each case, the explicit callout that neither refunds the customer yet. No rider-drop/reassignment mechanism exists in M1 (§3, §5.4).
- **Part F — Cross-cutting concerns (§8–§12).** Authorization, idempotency (a table of guard-per-layer), concurrency control, failure/reconciliation, and observability.
- **Part G — What's unresolved (§13, §15).** §13: open product/business questions. §15: gaps that surfaced from later additions to this doc (`note`, the rider-cannot-cancel constraint, `cook_availability.md`) — rider reassignment has no real spec, `order.md` is now stale, no endpoint table for the new actions.
- **Part H — Where this is going (§14, glossary).** The Milestone 2–4 roadmap and a short glossary of terms this doc coined.

## 1. Scope

**Goals:**
- The `Delivery` entity and its state machine, one row per paid order.
- Greedy nearest-rider dispatch over polled rider locations (no Redis GEO/PostGIS yet).
- Offer/accept protocol with TTL, race-proof accept, conflict-of-interest checks.
- Rider progressing a delivery (`AT_COOK` → `PICKED_UP`) and completing it.
- The completion transaction: escrow → cook/rider/platform wallets, using this codebase's real `WalletEntity`/`LedgerEntity`/`JournalEntity`, not the illustrative per-order account strings from the original draft.
- A `pending_balances` table that (a) tracks the customer's escrow hold per order so completion can validate it, and (b) tracks the cook's earning as held-but-credited pending a future batched-payout release.
- An `outbox` table + BullMQ relay for the one side effect this milestone has (kicking off the dispatch loop when the cook marks the order ready, and notifying on completion) — no business logic runs off it yet, only enqueue.
- Order-status projection: `Delivery.status` is authoritative; `orders.status` is a derived, best-effort projection of it (existing `OrderStatus` enum, no new values).

**Assumptions (M1):**
- Only the cook may cancel a `PAID` order (`cook_availability.md` §5) — no customer or rider cancel path.
- A rider who has picked up an order is assumed able to complete delivery. `FAILED` exists as an escape hatch (§7) but M1 treats it as rare, not a hardened path — no redelivery, no refund, no rider-fault distinction, no dispute mechanism.

**Downside of the "rider always delivers" assumption (flagged for the next milestone):**
- Genuinely unreachable customers, wrong addresses, or refused deliveries have no real recourse — the order sits `CANCELLED` with the customer's money stuck in escrow and no automated way back (§13.8).
- Nothing distinguishes a rider's honest failure from a rider abandoning/mishandling the food — `note` is free text, unverified, and there's no dispute-rate signal to catch a rider gaming it.
- No incentive against a rider marking `COMPLETED` instead of `FAILED` to avoid the friction of failing (money moves immediately either way) — ties into the location-proof-before-`COMPLETED` gap already flagged (§13.9).
- No redelivery attempt is possible even when the fix is trivial (e.g. customer just missed the door) — every failure is currently a dead end.

**Non-Goals (deferred — details in §14 Roadmap):**
- Redis GEO, PostGIS, live SSE tracking, rider push/socket — Milestone 3 of the original draft.
- Redelivery, disputes, reversal/clawback, refund-to-wallet on cancellation/failure — all require the refund flow, which is **v2** per product decision. `FAILED` only raises an ops alert; no money moves back to the customer yet.
- Cook payout release job (batched) and rider withdrawal — those are `wallet`/`disbursement` module work; this doc only produces the bookkeeping (`pending_balances`) they'll consume.
- Same-rider multi-cook consolidation, batched dispatch optimization, admin reassignment/reversal endpoints.

## 2. Context and codebase-fit decisions

How this milestone maps the original illustrative draft onto the real codebase (detail lives in the referenced sections, not repeated here):

1. **Layout & style.** Standard layering: `routes/v1/delivery`, `controllers/delivery`, `models/delivery/*.entity.ts`. `RouteError`, `AppDataSource.transaction` 

2. **Wallets.** Real `WalletEntity` rows (`ESCROW`, `COOK_EARNING`, `RIDER_EARNINGS`, `REVENUE`) via `getSystemWallet`/`getWallet` — no synthetic per-order account strings.

## 3. Order → delivery status mapping

`Delivery.status` is authoritative for the delivery leg; `orders.status` is driven by two different sources depending on the step — the **cook's own actions** (pre-dispatch prep states) and the **delivery transitions** (everything from dispatch onward). Both write `orders.status`, but never the same slice of the timeline twice.

**dispatch/offering begins when the cook marks the order ready, not at payment settlement.**

| Trigger | Actor | Order status | Delivery status |
|---|---|---|---|
| Payment settles | System (`payOrder`) | `PAID` | `Delivery` row created: `PENDING_DISPATCH` (not yet dispatched) |
| Cook starts cooking | Cook | `PREPARING` | `PENDING_DISPATCH` — order-module action, no delivery effect |
| Cook marks the meal ready | Cook | `AWAITING_PICKUP` | `PENDING_DISPATCH → OFFERING` — **this is the dispatch trigger** |
| Rider accepts an offer | Rider | `AWAITING_PICKUP` | `OFFERING → ASSIGNED` |
| Rider arrives at the cook | Rider | `AWAITING_PICKUP` | `ASSIGNED → AT_COOK` |
| Rider has the food | Rider | `COMMUTING` | `AT_COOK → PICKED_UP` |
| Rider delivers successfully | Rider | `DELIVERED` | `PICKED_UP → COMPLETED` — money moves |
| Rider fails the handoff | Rider | `COMMUTING` | `PICKED_UP → FAILED` — terminal. |
| Rider declines an offer | Rider | `AWAITING_PICKUP` (unchanged) | offer `DECLINED`; delivery stays `OFFERING`, next candidate offered (§5.3a) |
| Cook cancels the *order* itself (≥24h before `deliveryDate` — see `cook_availability.md` §5) | Cook | `PAID → CANCELLED` | any pre-pickup status `→ CANCELLED`, **terminal, no re-dispatch, refund** |

## 4. Data model

### 4.1 `deliveries`

```
- id: uuid
- order_id: uuid                    -- UNIQUE, one delivery per order
- cook_id: uuid
- customer_id: uuid
- assigned_rider_id: uuid | null
- status: DeliveryStatus
- pickup_lat / pickup_lng: numeric(100,6)   -- snapshot at creation
- dropoff_lat / dropoff_lng: numeric(100,6) -- snapshot at creation
- delivery_fee: numeric(100,6)      -- snapshot of orders.delivery_fee at creation
- created_at / updated_at: timestamp with time zone
- completed_at: timestamp with time zone | null
- failed_at: timestamp with time zone | null
- note: varchar(500) | null          -- optional in general; REQUIRED when transitioning to FAILED (§6.2)
```

```typescript
export enum DeliveryStatus {
  PENDING_DISPATCH = "PENDING_DISPATCH", // delivery row exists; cook hasn't marked the meal ready yet
  OFFERING = "OFFERING",                 // cook marked ready; offer loop running
  ASSIGNED = "ASSIGNED",
  AT_COOK = "AT_COOK",
  PICKED_UP = "PICKED_UP",               // rider has the food, en route
  COMPLETED = "COMPLETED",               // rider delivered → money moves
  FAILED = "FAILED",                     // rider could not complete handoff, terminal in M1
  CANCELLED = "CANCELLED",               // terminal — the cook cancelled the order; no re-dispatch mechanism exists in M1
}
```
### 4.2 `delivery_offers`

```
- id: uuid
- delivery_id: uuid
- rider_id: uuid
- offered_at: timestamp with time zone
- expires_at: timestamp with time zone
- outcome: PENDING | ACCEPTED | DECLINED | EXPIRED
- created_at / updated_at
```

Index: `(delivery_id, outcome)`.

### 4.3 `pending_balances`

```
- id: uuid
- wallet_id: uuid                    -- the wallet the hold is against
- reference_id: uuid                 -- order.id (escrow hold) or delivery.id (cook earning hold)
- reason: "ESCROW_HOLD" | "COOK_EARNING_PENDING"
- amount: numeric(100,6)             -- always positive
- status: HELD | RELEASED | REVERSED
- released_at: timestamp with time zone | null
- created_at / updated_at
```

`UNIQUE(wallet_id, reference_id, reason)` — the idempotency guard: a retried payment-settlement or completion can't double-insert the hold.

- `ESCROW_HOLD` row is inserted when payment settles (extends `order_payment.md`'s transaction), `RELEASED` when the delivery completes, and would become `REVERSED` by a v2 refund. It is what `completeDelivery` checks instead of a `delivery.escrowHeld` field.
- `COOK_EARNING_PENDING` row is inserted at completion alongside the ledger credit to the cook's wallet. `wallets.balance` already reflects the credit (cache-of-ledger invariant intact); this row is what a future withdrawal/payout check subtracts to compute what's actually payable out. Nothing in this milestone releases it — that's the batch-payout job, out of scope here.

### 4.4 `rider_availability`

```
- id: uuid
- rider_id: uuid                     -- UNIQUE
- online: boolean
- last_ping_at: timestamp with time zone
- latitude / longitude: numeric(100,6)
- active_delivery_id: uuid | null
- created_at / updated_at
```

Index: `UNIQUE(rider_id)`; partial index `(online, active_delivery_id)` for candidate search.

### 4.5 `outbox`

```
- id: uuid
- event_type: "DELIVERY_READY_FOR_DISPATCH" | "DELIVERY_COMPLETED"
- payload: jsonb
- status: PENDING | PUBLISHED | FAILED
- published_at: timestamp with time zone | null
- created_at
```

Index: partial `(status)` where `status = 'PENDING'`, for the relay's poll.

### 4.6 Ledger legs at completion

One journal (`EventType.DISBURSEMENT`, already defined, previously unused), four legs summing to zero:

```
escrow wallet         -amount = order.total     (debit)
cook wallet           +amount = order.subTotal  (credit)
rider wallet          +amount = order.deliveryFee (credit)
revenue wallet        +amount = order.serviceFee (credit)
```

`referenceId` on every leg = `delivery.id`. Invariant: `subTotal + deliveryFee + serviceFee === total` must hold going in (checked against the `ESCROW_HOLD` row's `amount`, which was itself snapshotted from `order.total` at payment time) — this is the `ESCROW_MISMATCH` guard.

## 5. Dispatch and matching

### 5.1 Candidate selection

```typescript
export interface MatchQuery {
  pickupLat: number;
  pickupLng: number;
  radiusMeters: number;
  excludeRiderIds: string[];
}

export async function findCandidateRiders(
  q: MatchQuery,
): Promise<Array<{ riderId: string; distanceMeters: number }>>;
```

Implementation: SQL bounding-box pre-filter on `rider_availability` (`online = true AND active_delivery_id IS NULL AND rider_id NOT IN (:excludeRiderIds)` plus a lat/lng delta derived from `radiusMeters`), then `geolib.getDistance` in application code to compute exact distance and filter/sort. This is the one function Milestone 3 swaps for a Redis `GEOSEARCH` call — its signature does not change.

### 5.2 Offer/accept loop

1. **Cook marks the order ready** (`POST /cook/orders/:id/ready`, §6.1) → in one transaction: `orders.status = 'AWAITING_PICKUP'`, `deliveries.status` conditionally flips `PENDING_DISPATCH → OFFERING`, and an `outbox` row (`DELIVERY_READY_FOR_DISPATCH`) is written.
2. Relay drains the outbox row to the `dispatch` BullMQ queue.
3. Dispatch worker calls `startDispatch(deliveryId)`: `PENDING_DISPATCH → OFFERING`, finds nearest eligible candidate, creates a `DeliveryOffer` (`expiresAt = now + 25s`), pushes to the rider (push notification — reuses `notificationQueue`; no dedicated socket in this milestone, `GET /rider/offers/current` is the only way a rider client learns of it).
4. On accept → `ASSIGNED` (§5.3). On decline/TTL expiry → next candidate at the same radius; radius expands `3km → 6km → 10km` after each full exhaustion of candidates at the current radius; after the 10km pass yields nothing, back off to `PENDING_DISPATCH`, re-arm via a delayed BullMQ job (60s), up to 5 total dispatch cycles, then log a `CRITICAL`-level ops alert and leave the delivery in `PENDING_DISPATCH` for manual `admin` reassignment (endpoint out of scope this milestone — direct DB/ops intervention for now, flagged in §13).
5. Eligibility filter: `online && idle (active_delivery_id IS NULL) && riderId !== order.cookId && riderId !== order.customerId && !alreadyOffered`.

### 5.3 Accept — the race-proof path

```typescript
export type AcceptOfferError =
  | { kind: "OFFER_NOT_FOUND" }
  | { kind: "OFFER_EXPIRED" }
  | { kind: "ALREADY_TAKEN" }
  | { kind: "RIDER_BUSY" };
```

Inside one `AppDataSource.transaction`:
1. Conditional `UPDATE delivery_offers SET outcome = 'ACCEPTED' WHERE id = :offerId AND rider_id = :riderId AND outcome = 'PENDING' AND expires_at > now()`. `affected !== 1` → `OFFER_NOT_FOUND`/`OFFER_EXPIRED` (a late accept after TTL is rejected here, before anything else is touched).
2. Conditional `UPDATE rider_availability SET active_delivery_id = :deliveryId WHERE rider_id = :riderId AND active_delivery_id IS NULL`. `affected !== 1` → `RIDER_BUSY` (roll back step 1's flip).
3. Conditional `UPDATE deliveries SET status = 'ASSIGNED', assigned_rider_id = :riderId WHERE id = :deliveryId AND status = 'OFFERING' AND assigned_rider_id IS NULL`. `affected !== 1` → `ALREADY_TAKEN` (roll back steps 1–2 — a concurrent accept on a different offer for the same delivery already won).

No row is read-then-compared-then-written; every step is a conditional `UPDATE` checked by `affected`, same pattern as `debitBalanceIfSufficient`/`reserveInventory`. This closes the "double accept" and "late accept after TTL" races named in the original draft without a separate row lock — the three conditional updates together are the lock.

### 5.3a Decline — the mirror of accept

```typescript
export type DeclineOfferError =
  | { kind: "OFFER_NOT_FOUND" }
  | { kind: "OFFER_EXPIRED" }
  | { kind: "ALREADY_RESOLVED" };  // already ACCEPTED/DECLINED/EXPIRED by something else
```

`POST /rider/offers/:id/decline`, guarded by `riderId === offer.riderId`. Single conditional `UPDATE delivery_offers SET outcome = 'DECLINED' WHERE id = :offerId AND rider_id = :riderId AND outcome = 'PENDING' AND expires_at > now()`. `affected !== 1` → `OFFER_NOT_FOUND`/`OFFER_EXPIRED`/`ALREADY_RESOLVED` (e.g. it already expired and was re-offered before the decline arrived — same late-response race `AcceptOffer` guards against, §5.3).

On success: `deliveries.status` stays `OFFERING` (never touched — declining doesn't undo an assignment, since none exists yet), and the offer loop immediately proceeds to the next eligible candidate (§5.2 step 4), same as a TTL expiry. No transaction needed beyond the single conditional `UPDATE` — unlike accept, decline never touches `rider_availability` or `deliveries`, so there's nothing else to roll back.

### 5.4 Vanished rider after accept

Out of scope for this milestone (no location-progress watchdog yet — requires the location-ping infra). Noted as a known gap: a rider who accepts and goes dark is not currently reclaimed automatically. Flagged in §13.

## 6. Flow

### 6.1 Delivery creation at payment settlement, and dispatch trigger at cook-ready

**a. Payment settlement — creates the delivery, does not dispatch it.** `payOrder`'s existing transaction (`Backend/spec document/order_payment.md` §4 step 6) gains two steps, inside the same transaction, after the existing conditional debit succeeds:

```
6g. INSERT pending_balances (wallet=escrowWallet, reference_id=order.id,
    reason='ESCROW_HOLD', amount=order.total, status='HELD')
    ON CONFLICT (wallet_id, reference_id, reason) DO NOTHING   -- idempotent on retry
6h. INSERT deliveries (order_id, cook_id, customer_id, status='PENDING_DISPATCH',
    pickup_*, dropoff_*, delivery_fee) — snapshot cook/customer coordinates
    from their current UserLocationEntity
```

No `outbox` row is written here — dispatch does not begin yet. `orders.status = PAID` (already step 6f) also moves inside this same transaction rather than the current post-transaction `Promise.all`, fixing an existing atomicity gap (payment could settle without the order flipping to `PAID` if the process died between the transaction and the `Promise.all`).

**b. Cook starts cooking (order-module action, not delivery).** `orders.status = PREPARING` — set whenever the cook begins prep. This doesn't touch `deliveries` at all; included here for flow completeness, but it's owned by the orders module per the existing architecture ("orders/ owns pre-dispatch states").

**c. Cook marks the meal ready — the actual dispatch trigger.** `POST /cook/orders/:id/ready`. One transaction:

```
- guard: order.cookId === req.userId; order.status === 'PREPARING' (or 'PAID')
- UPDATE orders SET status='AWAITING_PICKUP' WHERE id=:orderId
- UPDATE deliveries SET status='OFFERING' WHERE order_id=:orderId AND status='PENDING_DISPATCH'
  → affected !== 1: already dispatched or delivery missing — idempotent no-op / 404
- INSERT outbox (event_type='DELIVERY_READY_FOR_DISPATCH', payload={deliveryId, orderId})
```

This is the one point where an order-module status write and a delivery-module status write share a transaction — justified because the cook's single action (`ready`) has to atomically flip both, or a crash between them would leave the order `AWAITING_PICKUP` with a delivery that never dispatches (or vice versa).

### 6.2 Rider progresses the delivery

| Endpoint | Transition | Guard |
|---|---|---|
| `POST /rider/offers/:id/accept` | `OFFERING → ASSIGNED` | §5.3 |
| `POST /rider/deliveries/:id/at-cook` | `ASSIGNED → AT_COOK` | `assignedRiderId === req.userId`; conditional `UPDATE ... WHERE status='ASSIGNED'` |
| `POST /rider/deliveries/:id/picked-up` | `AT_COOK → PICKED_UP` | assigned-rider guard; conditional `UPDATE ... WHERE status='AT_COOK'`; sets `orders.status='COMMUTING'`. Rider-initiated — no cook action required at this step (§3). |
| `POST /rider/deliveries/:id/fail` | `PICKED_UP → FAILED` | assigned-rider guard; **`note` is required in the request body** (Joi `note: Joi.string().required()`) — a rider cannot fail a delivery without stating why, since nothing else records what went wrong; stored on `deliveries.note`. **Does not touch `orders.status`** — the rider cannot cancel an order (§1 Assumptions); an ops alert is raised instead, and the cook separately decides whether to cancel via `cook_availability.md` §5. **No refund in M1** — see §7 |
| `POST /rider/deliveries/:id/complete` | `PICKED_UP → COMPLETED` | §6.3 |

Every transition is a single conditional `UPDATE` checked by `affected`, guarded by the acting user id from `req.userId` (never the request body), matching the existing `order_payment.md` idempotency style. A repeat call after the transition already happened returns the current state (idempotent no-op), not an error — same as `payOrder`'s `SETTLED`/`PENDING` handling.

### 6.3 Completion — the money seam

```typescript
export type CompleteDeliveryError =
  | { kind: "DELIVERY_NOT_FOUND" }
  | { kind: "WRONG_ACTOR" }
  | { kind: "ILLEGAL_TRANSITION"; from: DeliveryStatus }
  | { kind: "ALREADY_COMPLETED" }
  | { kind: "ESCROW_MISMATCH" }
  | { kind: "LEDGER_WRITE_FAILED"; cause: string };
```

Inside one `AppDataSource.transaction`:

1. Row-lock the delivery (`SELECT ... FOR UPDATE`). If `status === 'COMPLETED'` → return success, idempotent no-op.
2. `assignedRiderId !== actingRiderId` → `WRONG_ACTOR`. `status !== 'PICKED_UP'` → `ILLEGAL_TRANSITION`.
3. Load the order for its `subTotal`/`deliveryFee`/`serviceFee`/`total`, and the `ESCROW_HOLD` `pending_balances` row for `order.id`. If missing, or its `amount !== order.total`, or `subTotal + deliveryFee + serviceFee !== total` → `ESCROW_MISMATCH` (roll back — a delivery that can't be proven to balance stays `PICKED_UP`, never `COMPLETED`).
4. Create the `DISBURSEMENT` journal.
5. Conditional debit on the escrow wallet (`debitBalanceIfSufficient`, amount `= total`) — `affected !== 1` → `LEDGER_WRITE_FAILED`, roll back (escrow should always have it, per step 3's proof, but the DB guard is the real correctness boundary, not the check).
6. Insert the four ledger legs (§4.6).
7. `creditBalance` on cook wallet (+subTotal), rider wallet (+deliveryFee), revenue wallet (+serviceFee) — all unconditional, same asymmetry as escrow's credit side in `order_payment.md`.
8. Insert `pending_balances` (`wallet=cookWallet, reference_id=delivery.id, reason='COOK_EARNING_PENDING', amount=subTotal, status='HELD'`).
9. `UPDATE pending_balances SET status='RELEASED', released_at=now() WHERE wallet_id=:escrowWalletId AND reference_id=:orderId AND reason='ESCROW_HOLD' AND status='HELD'`.
10. `UPDATE deliveries SET status='COMPLETED', completed_at=now() WHERE id=:id AND status='PICKED_UP'` — `affected !== 1` here would mean a concurrent completion won the row lock's race despite step 1's lock, which shouldn't happen under `FOR UPDATE`; treated as `LEDGER_WRITE_FAILED` defensively.
11. `UPDATE orders SET status='DELIVERED' WHERE id=:orderId`.
12. Insert `outbox` row (`DELIVERY_COMPLETED`).

On any thrown error before commit, nothing above persisted — the transaction rolls back as a unit, delivery stays `PICKED_UP`, retriable.

## 7. Failure handling (Milestone 1 scope)

Per the product decision that refund is v2, this milestone handles failure paths **without moving money back**:

- **`FAILED` (customer unreachable at the dropoff).** Rider calls `.../fail` from `PICKED_UP` with a required `note` (§6.2). Sets `deliveries.status = 'FAILED'`, `note`, `failed_at`. **`orders.status` is untouched** — the rider cannot cancel an order (§1 Assumptions); only the cook can, via `cook_availability.md` §5, and nothing does that automatically here. Ops alert logged; a human (cook or ops) decides next steps — redeliver, or cancel the order themselves. No redelivery loop yet, and if the cook does cancel, escrow is still not refunded — same gap as §13.8.
- **No pre-pickup rider drop or cook-initiated rider-swap exists in M1** (§3). An assigned rider who goes silent before pickup has no recovery path other than the (unbuilt) vanished-rider watchdog (§5.4) or the cook cancelling the whole order.
- **Cook cancels the order itself**, per `cook_availability.md` §5 (`≥ 24h` before `deliveryDate`, cook-only): `orders.status = 'CANCELLED'`, and if a `Delivery` row exists in any pre-pickup status, it moves to `CANCELLED` **terminal, no re-dispatch** — both flips in one transaction. Same unrefunded-escrow gap as above.
- **No riders found after full radius expansion.** Ops alert only (§5.2 step 4); no customer-facing cancel-with-refund yet, same reason as above.

## 8. Authorization

- Same middleware chain as the rest of the API: `validateJwtToken, requireAuth, requireCompleteProfile`, role-scoped routers (`/rider/*` behind a rider-role guard mirroring `ensureUserIsACook`; `/cook/*` reuses `ensureUserIsACook`).
- **Assigned-actor enforcement**: every rider-facing delivery mutation checks `delivery.assignedRiderId === req.userId`, derived from the JWT, never the body.
- **Conflict-of-interest**: dispatch excludes `riderId === order.cookId` and `riderId === order.customerId`.
- No admin endpoints in this milestone (reassign/reverse are out of scope, §1).

## 9. Idempotency

| Layer | Guard |
|---|---|
| Delivery creation at payment settlement | `UNIQUE(order_id)` on `deliveries` — a retried `payOrder` transaction can't create a second delivery for the same order. |
| Escrow hold | `UNIQUE(wallet_id, reference_id, reason)` on `pending_balances`, `ON CONFLICT DO NOTHING`. |
| Offer accept | The three conditional `UPDATE`s in §5.3 — none of them re-runnable into a double-assign. |
| Rider progress transitions | Conditional `UPDATE ... WHERE status = :expected`; a repeat call sees `affected = 0` and the controller returns the current (already-transitioned) state rather than erroring. |
| Completion | `status === 'COMPLETED'` short-circuits to success (step 1, §6.3) — a BullMQ retry or a client double-tap on "complete" is a safe no-op. |
| Outbox → BullMQ relay | Relay polls `status = 'PENDING'`, marks `PUBLISHED` after a successful `queue.add` with `jobId = outbox.id` (BullMQ dedupes on `jobId`), so a relay crash between DB update and queue ack doesn't double-publish. |

## 10. Concurrency control

- Every state transition is a conditional `UPDATE ... WHERE <expected state>` checked by `affected`, never a `SELECT` then compare then `UPDATE` — same fix already applied three times in this codebase (`reserveInventory`, wallet debit, now delivery transitions).
- Completion additionally row-locks the delivery (`FOR UPDATE`) before its guards, since it's the money-moving step and the codebase's own money rule requires it.
- No redlock is needed for delivery transitions (unlike wallet payment) — there's no "same customer double-tapping the same debit" shape here; the conditional `UPDATE`s alone resolve every race named in §5.3.
- The outbox write happens inside the same DB transaction as the state change it announces; the BullMQ enqueue happens after commit, via the relay, never inside the transaction (BullMQ is Redis-backed and can't participate in a Postgres transaction).

## 11. Failure and reconciliation

- **Ledger write fails mid-completion** → whole transaction rolls back, delivery stays `PICKED_UP`, retriable, no partial credit exists. Verified by the same reasoning `order_payment.md §8` already relies on for its own transaction.
- **Outbox row written, relay hasn't drained it yet, process restarts** → the row is still `PENDING`; the relay's next poll picks it up. No data lost, at-least-once delivery to BullMQ, so any downstream consumer (none built yet beyond enqueue) must be idempotent when it exists.
- **Dispatch cycle exhausts all candidates** → back off, re-arm, cap at 5 cycles, then ops alert (§5.2). This is a stuck-order state, not a crash — must be visible in logs/metrics per §12.
- **`ESCROW_MISMATCH` at completion** → should never happen if `order_payment.md`'s invariant (`subTotal + deliveryFee + serviceFee === total`) held at payment time; if it fires, it's a books-integrity incident, alert-worthy, and the delivery is deliberately left stuck at `PICKED_UP` rather than settled incorrectly.
- **No sweep exists yet** for deliveries stuck in `OFFERING`/`PENDING_DISPATCH` past the 5-cycle cap, or `ASSIGNED` with a rider who never progresses — both are the "vanished rider" and "no scheduler" gaps named in §5.4/§13, not solved by this milestone.

## 13. Open questions (business/product decisions — not decided here)

1. **Migrating `orders`' money columns to `numeric(100,6)`.** Recommended, but it's a schema change against a table with live data — needs explicit sign-off and a hand-reviewed migration, and is not part of this feature's migration.
2. **Cook-cancel-with-refund and no-rider-found-with-refund.** Both are explicitly unsupported until the v2 refund flow exists (§7). Until then, what should actually happen operationally when they occur (manual ops refund? block the cook from cancelling at all post-payment?) needs a decision before this ships to real cooks.
3. **Failed-attempt fee, 90-minute redelivery window, dispute window.** Not implemented in M1 (redelivery/dispute both require the refund flow). Revisit alongside v2.
4. **Rider offer TTL / radius / dispatch-cycle cap** — used 25s / 3–6–10km / 5 cycles as reasonable defaults per the original draft's own ranges; not yet validated against real rider density and open to adjustment.
5. **Vanished-rider watchdog** (accepted then goes dark) — not built; needs the location-ping infra (Milestone 3) or a simpler timer-only stand-in decided separately.
6. **Migrations.** Entities in this spec are designed but no migration files are generated yet, per instruction — they'll be generated and hand-reviewed at implementation time, after this spec is approved.
7. **No reassignment path for a stuck `ASSIGNED` delivery** (§3, §5.4) — with the operational-drop mechanism removed, an assigned rider who goes silent pre-pickup is unrecoverable in M1 short of the cook cancelling the entire order. Needs a decision: is that acceptable for launch, or does M1 need at least a manual admin-reassign endpoint even though it was previously deferred to Milestone 4?
8. **A cook-cancelled order leaves escrow unrefunded** (§7, `cook_availability.md` §5) — a customer-visible "cancelled" order with no refund issued is a support/trust risk that needs sign-off before this ships. Separately, a `FAILED` delivery leaves the order in limbo (`orders.status` unchanged, no automatic cancel per §1 Assumptions) until a human — cook or ops — acts on it; there's no SLA or escalation path for how long that's allowed to sit.
9. **Location proof before `COMPLETED`.** Consideration raised, **not implemented in M1**: `.../complete` currently trusts the rider's self-report alone (§6.3) — nothing checks that the rider is actually physically at the customer's `dropoff` location when they call it. A geofence check (rider's last-known `rider_availability` lat/lng within some radius of `dropoff` at the moment of completion) would reduce the risk of a rider marking `COMPLETED` before genuinely delivering, which matters because completion is the exact instant money moves (§6.3). Open questions this raises when it's picked up: what radius counts as "arrived," what happens on a mismatch (hard block vs. flag-and-allow-with-an-ops-review-note), whether it also applies to `AT_COOK`, and whether it needs fresh GPS at that moment vs. the last ping (staleness tolerance) — all product/policy decisions, not decided here. Also depends on rider location actually being tracked with enough freshness/accuracy, which M1's polled `rider_availability` (no live GEO yet, §2.5) may not provide well enough — likely a Milestone 3 pairing with real-time location.

## 14. Roadmap (deferred, unchanged in substance from the original draft)

- **Milestone 2** — refund flow (unblocks cancel/no-rider/dispute), reversal, reconciliation job, batch cook payout release (consumes `pending_balances`).
- **Milestone 3** — Redis GEO ingest (swaps `findCandidateRiders`), SSE customer tracking, rider socket + push offers, vanished-rider watchdog, **automatic online-rider detection** (v2 goal, added per your instruction): in M1, `rider_availability.online` is only ever a manual toggle via `POST /rider/availability` (§4.4) — a rider who closes the app or loses connectivity without explicitly going offline still shows as `online` and can be offered deliveries they'll never see. Once persistent sockets exist (this milestone), `online` should be derived from actual connection state (socket connected + recent location ping within a freshness window) rather than trusted purely from the rider's last manual toggle — closing the same "riders can go silently unreachable" gap the vanished-rider watchdog addresses on the assigned side, but for *unassigned* idle riders before they're ever offered anything.
- **Milestone 4** — redelivery flow, failed-handoff refund policy, dispute-rate monitoring, risk-scored withdrawal, admin reassign/reverse endpoints.

## Appendix — glossary

- **Escrow hold** — the `pending_balances` row recording that a customer's paid-in funds for an order are held pending delivery outcome.
- **Cook earning pending** — the `pending_balances` row recording that a cook's completed-delivery credit is not yet eligible for external payout (batch cadence, v2).
- **Outbox** — a DB table written inside the same transaction as the state change it announces, relayed to BullMQ, guaranteeing the event matches committed state.
- **Completion** — the rider's "delivered" transition; the sole trigger that moves escrow to the cook/rider/platform wallets.

## 15. Known gaps from this round of spec changes (not yet resolved)

Scoped to what surfaced while adding `note`, the rider-cannot-cancel-an-order constraint (§1 Assumptions), and `cook_availability.md` — separate from the pre-existing Milestone 2–4 deferrals in §14.

1. **No rider reassignment mechanism exists in M1 at all** (§3, §5.4, §13.7) — a rider drop, a cook-initiated swap, and the vanished-rider watchdog are all explicitly disallowed/unbuilt. An assigned rider going dark pre-pickup has no recovery path short of the cook cancelling the entire order. This is a real launch-readiness question, not just a technical gap.

2. **`DeliveryStatus.CANCELLED` no longer has an overload** — with the operational-drop mechanism removed, it has exactly one meaning (cook-initiated order cancel). This resolves the earlier-flagged overload; no action needed here.

3. **`cook_availability.md`'s own open questions are all still open** — no refund on cook-cancel (needs sign-off), no rule for opening a second `OPEN` window while one exists, no sweep to auto-`CLOSE` a passed window, no check that the cook's "ready" signal actually happens near the declared `deliveryDate`, `next_available_date` left on `MealEntity` as unaddressed cleanup, and no migration generated yet for any of it.

4. **`order.md` is now stale relative to this doc.** Its cancellation section only describes the pre-payment, customer-initiated `PENDING → CANCELLED` path. It hasn't been updated to reflect that a `PAID` order can now also reach `CANCELLED` via a cook-initiated cancel (`cook_availability.md` §5) or a `FAILED` handoff (§7) — both new, both undocumented in `order.md` itself. There's also no defined customer-facing notification/messaging for either case, which matters given neither path refunds the customer yet.

5. **`deliveries.note` is a single free-text field**, required only on `FAILED`. Not decided: whether the cook-initiated cancel path should also require/capture a reason, and whether a structured reason code (enum, closer to the original draft's dropped `DeliveryAttempt.outcome`) would serve reconciliation/metrics better than free text alone.

6. **No endpoint/API-surface table reflects the new actions.** `POST /cook/availability` and the cook-initiated order-cancel endpoint are described in prose across this conversation but aren't yet listed anywhere as a routes table, the way the rest of §6.2 is.
