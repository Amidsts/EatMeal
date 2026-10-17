# Delivery System — Milestone 1 (Core Delivery Leg)

## Document map

- **Part A — Scope & framing (§1–§2).** What Milestone 1 covers and defers, and how it fits this codebase's conventions (wallets, money type, rider location, escrow tracking, outbox).
- **Part B — State model (§3–§4).** §3: how order status maps to delivery status, and what triggers each step. §4: the schema — `deliveries`, `delivery_offers`, `pending_balances`, `rider_availability`, `outbox` — and the four completion ledger legs.
- **Part C — Dispatch (§5).** Candidate selection, the offer loop (TTL, radius, cycles, backoff, recovery sweep), race-proof accept and decline. §5.5 covers the acknowledged vanished-rider gap.
- **Part D — The flow itself (§6).** Delivery creation at payment settlement, cook actions (preparing, ready, cancel), rider progression, and the completion transaction (§6.4) — the point where money moves.
- **Part E — Failure paths (§7).** `FAILED`, cook cancel and no-rider-found — none of them refunds the customer yet.
- **Part F — Cross-cutting concerns (§8–§12).** Authorization, idempotency, concurrency control, failure and reconciliation, observability.
- **Part G — Open questions (§13).**
- **Part H — Where this is going (§14, glossary).**

Pre-testing setup (migration, system-wallet seed, test actors, worker) lives in `Backend/pre-testing-checklist.md`.

## 1. Scope

**Goals:**

- The `Delivery` entity and its state machine, one row per paid order.
- Greedy nearest-rider dispatch over polled rider locations (no Redis GEO/PostGIS yet).
- Offer/accept protocol with TTL, race-proof accept, conflict-of-interest checks.
- Rider progressing a delivery (`AT_COOK` → `PICKED_UP`) and completing it.
- The completion transaction: escrow → cook/rider/platform wallets, using this codebase's real `WalletEntity`/`LedgerEntity`/`JournalEntity`.
- A `pending_balances` table. It (a) tracks the customer's escrow hold per order so completion can validate it, and (b) tracks the cook's earning as credited but held until a future batched payout releases it.
- An `outbox` table + BullMQ relay for this milestone's side effects: starting the dispatch loop when the cook marks the order ready, and notifying on completion.
- Cook order actions that sit next to delivery: preparing, ready (the dispatch trigger), and cancel of a paid order.
- Order-status projection: `Delivery.status` is authoritative; `orders.status` is a derived, best-effort projection of it (existing `OrderStatus` enum, no new values).

**Assumptions (M1):**

- Only the cook may cancel a `PAID` order — no customer or rider cancel path after payment.
- A rider who has picked up an order is assumed able to complete delivery. `FAILED` exists as an escape hatch (§7) but M1 treats it as rare, not a hardened path — no redelivery, no refund, no rider-fault distinction, no dispute mechanism.

**Downside of the "rider always delivers" assumption (flagged for the next milestone):**

- Genuinely unreachable customers, wrong addresses and refused deliveries have no real recourse. The customer's money stays in escrow with no automated way back (§13).
- Nothing distinguishes a rider's honest failure from a rider abandoning or mishandling the food. `note` is free text, unverified, and there's no dispute-rate signal.
- Nothing discourages a rider from marking `COMPLETED` instead of `FAILED`. Completing avoids the friction of failing, and the money moves immediately (see the geofence question, §13).
- No redelivery attempt is possible even when the fix is trivial.

**Non-Goals (deferred — §14):**

- Redis GEO, PostGIS, live SSE tracking, rider push/socket.
- Redelivery, disputes, reversal/clawback, refund-to-wallet on cancellation/failure — all require the refund flow (**v2**). `FAILED`, cook cancel and no-rider-found only raise ops alerts; no money moves back to the customer.
- Cook payout release (batched) and rider withdrawal — `wallet`/`disbursement` work; this doc only produces the `pending_balances` bookkeeping they'll consume.
- Same-rider multi-cook consolidation, batched dispatch optimization, admin reassignment/reversal endpoints.

## 2. Context and codebase fit

1. **Layout & style.** Standard layering:
   - `routes/v1/cook`, `routes/v1/rider`;
   - `controllers/delivery` (dispatch, rider actions, completion) and `controllers/orders` (cook preparing/cancel);
   - `models/{delivery,deliveryOffer,pendingBalance,riderAvailability,outbox}`.

   Errors are `RouteError`; money moves inside `AppDataSource.transaction`.

2. **Wallets.** Real `WalletEntity` rows via `getSystemWallet`/`getWallet`:
   - `ESCROW` and `REVENUE` are system wallets and must be seeded;
   - `COOK_EARNING` and `RIDER_EARNINGS` are the user's own wallet, created by `POST /v1/wallet`, which also provisions a provider bank account.

   A bare wallet row is never inserted lazily, because `createWallet` would then find it and skip creating the bank account. Instead:
   - a cook must have a `COOK_EARNING` wallet in the order's currency to mark an order ready;
   - a rider must have a `RIDER_EARNINGS` wallet to go online;
   - completion fails closed if any of the four wallets is missing.

3. **Money type.** Every money column in the codebase is `numeric(100, 6)` and typed `string` in TypeScript, which is what pg returns. This covers ledger, wallets, payments, wallet funding, orders, order items and meal price. Arithmetic is exact decimal at scale 6 via `utils/money.ts` (BigInt micro-units). No float ever touches a money value, so every money comparison in this doc is exact. The 10% service fee is rounded half-up to 2 dp. Meal `price` must be positive and is rounded to 2 dp on input.
4. **Locations.** Pickup and drop-off are snapshots of the cook's and customer's **profile** location (`UserLocationEntity`, set at complete-profile). The free-text `orders.delivery_address` is not geocoded. The drop-off coordinates are only used for the deferred geofence (§13). The columns are nullable: a missing cook location doesn't fail payment; dispatch backs off and eventually alerts.
5. **Rider location.** `rider_availability` is a polled position, set by the rider through `POST /v1/rider/availability`.
6. **Notifications.** The notification worker is disabled (`workers/index.ts`), so offers are not pushed. `GET /v1/rider/offers/current` is the only way a rider learns of an offer in M1.

## 3. Order → delivery status mapping

`Delivery.status` is authoritative for the delivery leg. `orders.status` is written by two sources:

- the **cook's own actions**, for the pre-dispatch prep states;
- the **delivery transitions**, for everything from dispatch onward.

The two never write the same slice of the timeline. **Dispatch begins when the cook marks the order ready, not at payment settlement.**

| Trigger                        | Actor                 | Order status                                     | Delivery status                                                               |
| ------------------------------ | --------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------- |
| Payment settles                | Customer (`payOrder`) | `PENDING → PAID`                                 | row created: `PENDING_DISPATCH`                                               |
| Cook starts cooking            | Cook                  | `PAID → PREPARING`                               | no effect                                                                     |
| Cook marks the meal ready      | Cook                  | `PAID`/`PREPARING → AWAITING_PICKUP`             | `PENDING_DISPATCH → OFFERING` — **the dispatch trigger**                      |
| Rider declines / offer expires | Rider / system        | unchanged                                        | offer `DECLINED`/`EXPIRED`; stays `OFFERING`, next candidate (§5.2)           |
| No rider after 5 cycles        | System                | unchanged (`AWAITING_PICKUP`)                    | `OFFERING → PENDING_DISPATCH`, critical alert                                 |
| Rider accepts an offer         | Rider                 | `AWAITING_PICKUP`, `dispatcher_id` set           | `OFFERING → ASSIGNED`                                                         |
| Rider arrives at the cook      | Rider                 | `AWAITING_PICKUP`                                | `ASSIGNED → AT_COOK`                                                          |
| Rider has the food             | Rider                 | `AWAITING_PICKUP → COMMUTING`                    | `AT_COOK → PICKED_UP`                                                         |
| Rider delivers successfully    | Rider                 | `COMMUTING → DELIVERED`                          | `PICKED_UP → COMPLETED` — money moves                                         |
| Rider fails the handoff        | Rider                 | unchanged (`COMMUTING`)                          | `PICKED_UP → FAILED` — terminal                                               |
| Cook cancels the order         | Cook                  | `PAID`/`PREPARING`/`AWAITING_PICKUP → CANCELLED` | any pre-pickup status → `CANCELLED` — terminal, no re-dispatch, **no refund** |

## 4. Data model

### 4.1 `deliveries`

```
- id: uuid
- order_id: uuid                    -- UNIQUE, one delivery per order
- cook_id: uuid
- customer_id: uuid
- assigned_rider_id: uuid | null
- status: DeliveryStatus
- pickup_lat / pickup_lng: numeric(100,6) | null    -- cook's profile location at payment
- dropoff_lat / dropoff_lng: numeric(100,6) | null  -- customer's profile location at payment
- delivery_fee: numeric(100,6)      -- snapshot of orders.delivery_fee
- dispatch_cycle: int default 0     -- full 3→6→10km passes that found nobody
- note: varchar(500) | null         -- required when transitioning to FAILED
- completed_at / failed_at: timestamp with time zone | null
- created_at / updated_at: timestamp with time zone
```

Indexes: `UNIQUE(order_id)`, `(assigned_rider_id, status)`.

```typescript
export enum DeliveryStatus {
  PENDING_DISPATCH = "PENDING_DISPATCH", // not dispatched yet, or dispatch gave up
  OFFERING = "OFFERING", // offer loop running
  ASSIGNED = "ASSIGNED",
  AT_COOK = "AT_COOK",
  PICKED_UP = "PICKED_UP", // rider has the food
  COMPLETED = "COMPLETED", // money moved, terminal
  FAILED = "FAILED", // handoff failed, terminal in M1
  CANCELLED = "CANCELLED", // cook cancelled the order, terminal
}
```

Pre-pickup statuses (cook-cancellable): `PENDING_DISPATCH`, `OFFERING`, `ASSIGNED`, `AT_COOK`.

### 4.2 `delivery_offers`

```
- id: uuid
- delivery_id: uuid
- rider_id: uuid
- cycle: int                        -- deliveries.dispatch_cycle when offered
- offered_at: timestamp with time zone   -- DB clock (now())
- expires_at: timestamp with time zone   -- DB clock, offered_at + 25s
- outcome: PENDING | ACCEPTED | DECLINED | EXPIRED
- created_at / updated_at
```

Indexes: `(delivery_id, outcome)`, `(rider_id, outcome)`, and **partial unique `(delivery_id) WHERE outcome = 'PENDING'`**. The partial unique index means at most one live offer per delivery. It is the DB guard against two concurrent dispatch steps offering the same delivery to two riders.

### 4.3 `pending_balances`

```
- id: uuid
- wallet_id: uuid
- reference_id: uuid                 -- order.id (escrow hold) or delivery.id (cook earning)
- reason: ESCROW_HOLD | COOK_EARNING_PENDING
- amount: numeric(100,6)             -- always positive
- status: HELD | RELEASED | REVERSED
- released_at: timestamp with time zone | null
- created_at / updated_at
```

`UNIQUE(wallet_id, reference_id, reason)` — a retried settlement or completion can't double-insert.

- **`ESCROW_HOLD`:**
  - inserted when payment settles (§6.1), with `amount = payment.amount`;
  - `RELEASED` when the delivery completes;
  - would become `REVERSED` when the v2 refund exists.

  It is what completion checks to prove the escrow balances.

- **`COOK_EARNING_PENDING`:** inserted at completion alongside the cook's ledger credit. `wallets.balance` already includes the credit; this row is what a future payout check subtracts to get the amount actually payable. Nothing in M1 releases it.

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

Indexes: `UNIQUE(rider_id)`, `(online, active_delivery_id)`. `online` is a manual toggle; going offline never clears `active_delivery_id`.

### 4.5 `outbox`

```
- id: uuid
- event_type: DELIVERY_READY_FOR_DISPATCH | DELIVERY_COMPLETED
- payload: jsonb                     -- { deliveryId, orderId }
- status: PENDING | PUBLISHED | FAILED
- published_at: timestamp with time zone | null
- created_at
```

Index: partial `(status) WHERE status = 'PENDING'`, for the relay's poll.

### 4.6 Ledger legs at completion

One `DISBURSEMENT` journal, four legs summing to zero, `reference_id = delivery.id`, `reason = "delivery_disbursement"`:

```
escrow wallet    -order.total        (debit, conditional)
cook wallet      +order.subTotal     (credit)
rider wallet     +order.deliveryFee  (credit)
revenue wallet   +order.serviceFee   (credit)
```

**Invariant (the `ESCROW_MISMATCH` guard).** Going in, all of the following must hold, compared exactly:

- `subTotal + deliveryFee + serviceFee == total`;
- the `ESCROW_HOLD` row exists and is `HELD`;
- the hold's `amount == total`.

## 5. Dispatch and matching

### 5.1 Candidate selection

```typescript
export async function findCandidateRiders(
  q: MatchQuery,
): Promise<CandidateRider[]>;
// MatchQuery { pickupLat, pickupLng, radiusMeters, excludeRiderIds }
// CandidateRider { riderId, distanceMeters }
```

The SQL bounding-box pre-filter on `rider_availability` is:

- `online = true AND active_delivery_id IS NULL AND rider_id NOT IN (:excludeRiderIds)`;
- plus a lat/lng box derived from `radiusMeters`.

Application code then computes the exact distance with `geolib.getDistance`, filters and sorts. Milestone 3 swaps this function for Redis `GEOSEARCH` without changing its signature.

**Excluded riders:**

- riders already offered this delivery **in the current cycle**;
- the order's cook and customer (conflict of interest).

### 5.2 The offer loop

1. **Cook-ready** (§6.2) flips the delivery `PENDING_DISPATCH → OFFERING` and writes a `DELIVERY_READY_FOR_DISPATCH` outbox row in the same transaction.
2. **After commit,** the row is published to the `Delivery` BullMQ queue:
   - The fast path is an enqueue straight from cook-ready.
   - The backstop is the repeatable relay job (every 10s), which drains `PENDING` rows.
   - Both use `jobId = outbox.id`, and the job expects cycle 0.
3. **Dispatch step** (`dispatchNextOffer`):
   - **No-op** when the delivery is not `OFFERING`, a `PENDING` offer already exists, or the job's expected cycle no longer matches `dispatch_cycle`.
   - **Candidate search:** try 3 km, then 6 km, then 10 km, and offer to the nearest hit.
   - **Enqueuing the offer:** the offer-expiry job (`jobId = expire-<offerId>`, delay TTL + 1s) is enqueued first. Then, under the delivery row lock, the step re-checks `OFFERING` and the cycle, and inserts the offer. The one-pending index makes a racing insert a no-op.
4. **Nobody within 10 km → backoff.** Under the delivery row lock, the step re-checks: still `OFFERING`, same cycle, no `PENDING` offer.
   - It then advances `dispatch_cycle`.
   - It re-arms a delayed dispatch 60s later (`jobId = <deliveryId>-cycle-<n>`, expecting the new cycle).
   - After the 5th empty cycle, it moves the delivery to `PENDING_DISPATCH` and logs a critical alert instead of re-arming. A human must intervene (no admin endpoint in M1). To retry by hand, reset `status = 'OFFERING', dispatch_cycle = 0` together.
5. **Offer expiry (TTL 25s):**
   - The expiry job moves the offer `PENDING → EXPIRED` (conditional).
   - Then it advances the loop if the offer is `EXPIRED` **or** `DECLINED`, but only while it is still the delivery's current offer: the latest offer, same `dispatch_cycle`, delivery `OFFERING`.
   - This makes the expiry job the backstop for a decline whose dispatch enqueue was lost. A repeated or late trigger is a no-op.
6. **Recovery sweep** (repeatable, every 30s, per-row error handling, oldest first). It repairs any lost queue write:
   - expires `PENDING` offers more than 30s past `expires_at` (DB clock) and advances them;
   - re-dispatches `OFFERING` deliveries with no live offer and no delivery or offer activity for 90s (backoff + 30s).

**Tuning defaults:**

- TTL 25s;
- radii 3/6/10 km;
- 60s backoff;
- 5 cycles;
- sweep grace 30s / idle 90s.

These are unvalidated defaults (§13).

### 5.3 Accept — the race-proof path

`POST /v1/rider/offers/:offerId/accept`. The offer must belong to the caller, otherwise 404. A repeat accept of an already-`ACCEPTED` offer returns the delivery.

Inside one transaction:

1. Lock the delivery row (`FOR UPDATE`) — same lock order as dispatch and cook-cancel.
2. `UPDATE delivery_offers SET outcome='ACCEPTED' WHERE id AND rider_id AND outcome='PENDING' AND expires_at > now()` → miss: `OFFER_EXPIRED` / `OFFER_ALREADY_RESOLVED`.
3. `UPDATE rider_availability SET active_delivery_id=:deliveryId WHERE rider_id AND active_delivery_id IS NULL` → miss: `RIDER_BUSY`.
4. `UPDATE deliveries SET status='ASSIGNED', assigned_rider_id WHERE id AND status='OFFERING'` → miss: `OFFER_ALREADY_TAKEN`.
5. `UPDATE orders SET dispatcher_id = :riderId`.

Any miss rolls back the whole transaction. Race-loss errors are 400 (`HttpCode` has no 409).

### 5.4 Decline

`POST /v1/rider/offers/:offerId/decline`. The offer must belong to the caller, otherwise 404.

- It is a single conditional `UPDATE ... SET outcome='DECLINED' WHERE ... outcome='PENDING' AND expires_at > now()`. A miss returns `OFFER_EXPIRED` / `OFFER_ALREADY_RESOLVED`.
- A repeat decline of an already-`DECLINED` offer returns without doing anything.
- On success, it enqueues a fast-path dispatch job (`jobId = declined-<offerId>`) that goes through the same current-offer guard as expiry (§5.2 step 5).
- An enqueue failure is only logged, because the offer's own expiry job advances the loop at TTL.
- The delivery row is never touched.

### 5.5 Vanished rider after accept

Out of scope for M1 (no location-progress watchdog). A rider who accepts and goes dark is not reclaimed automatically; the only recovery is the cook cancelling the order (§13).

## 6. Flow

### 6.1 Payment settlement — creates the delivery, does not dispatch it

`payOrder` (`order_payment.md` §4 step 6) runs in one transaction:

1. Conditional debit of the customer's wallet.
2. Two ledger legs.
3. Escrow credit.
4. `payments.status = SETTLED`.
5. **Conditional** `orders.status = PAID WHERE status = 'PENDING'`. A miss rolls back; it means the expiry sweep or a cancel won.
6. Insert the `ESCROW_HOLD` pending balance, `ON CONFLICT DO NOTHING`.
7. Insert the `deliveries` row (`PENDING_DISPATCH`, location snapshots, `delivery_fee`), `ON CONFLICT (order_id) DO NOTHING`.

No outbox row is written here. An order with `total <= 0` is rejected before any wallet is touched.

### 6.2 Cook actions (`/v1/cook/orders/:orderId/*`, cook-only)

- **`preparing`**
  - Conditional `PAID → PREPARING` on the cook's own order.
  - A repeat call returns the order.
  - No delivery effect.
- **`ready`** (the dispatch trigger)
  - Requires order `PAID`/`PREPARING` and a `COOK_EARNING` wallet in the order's currency.
  - One transaction, delivery row first:
    - conditional delivery `PENDING_DISPATCH → OFFERING`;
    - conditional order `→ AWAITING_PICKUP`;
    - insert the outbox row.
  - Then publish the outbox row (§5.2 step 2).
  - Returns the order. It is idempotent, including under concurrent taps: the loser re-reads and returns the `AWAITING_PICKUP` order.
- **`cancel`**
  - Requires order `PAID`/`PREPARING`/`AWAITING_PICKUP`.
  - One transaction:
    - lock the delivery; reject with 400 if it's past pickup;
    - delivery → `CANCELLED`;
    - any `PENDING` offer → `EXPIRED`;
    - the assigned rider's `active_delivery_id` is cleared;
    - conditional order `→ CANCELLED`;
    - reserved stock is restored.
  - A repeat call on a `CANCELLED` order returns it.
  - **Escrow is not refunded** (`ESCROW_HOLD` stays `HELD`).
  - The `cook_availability.md` §5 rule "≥ 24h before `deliveryDate`" is **not enforced**, because orders have no delivery date yet.

### 6.3 Rider progresses the delivery (`/v1/rider/deliveries/:deliveryId/*`, rider-only)

| Endpoint        | Transition              | Also                                                                                                             |
| --------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `at-cook`       | `ASSIGNED → AT_COOK`    | —                                                                                                                |
| `picked-up`     | `AT_COOK → PICKED_UP`   | order `AWAITING_PICKUP → COMMUTING` (conditional, same transaction)                                              |
| `fail` `{note}` | `PICKED_UP → FAILED`    | `note` required (1–500 chars), `failed_at` set, rider freed; **order untouched**, critical alert, no refund (§7) |
| `complete`      | `PICKED_UP → COMPLETED` | §6.4                                                                                                             |

- Every transition is a conditional update guarded by `assigned_rider_id = req.userId`. Another rider's delivery returns 404.
- A repeat call once the delivery is already in the target state returns the current delivery.
- Any other state returns 400 `ILLEGAL_TRANSITION`.

### 6.4 Completion — the money seam

`POST /v1/rider/deliveries/:deliveryId/complete`.

**Before the transaction:**

- Load the delivery for the caller: not theirs → 404; already `COMPLETED` → return it.
- Resolve the escrow, revenue, cook and rider wallets in the order's currency. Any missing → 400 plus a critical log.

**Inside one transaction:**

1. Lock the delivery (`FOR UPDATE`). Re-check the actor (404), `COMPLETED` (no-op) and `PICKED_UP` (otherwise 400).
2. Load the order and the `ESCROW_HOLD`. If the §4.6 invariant fails → `ESCROW_MISMATCH` (400 plus critical log). The delivery stays `PICKED_UP`.
3. Create the `DISBURSEMENT` journal.
4. `debitBalance(escrow, total)` → a miss throws and rolls back.
5. Insert the four ledger legs (§4.6).
6. `creditBalance` for cook, rider and revenue; each must hit exactly one row.
7. Insert `COOK_EARNING_PENDING` (`HELD`, `amount = subTotal`).
8. Release `ESCROW_HOLD` (conditional on `HELD`).
9. Delivery `PICKED_UP → COMPLETED`, `completed_at` (conditional).
10. Order `COMMUTING → DELIVERED`, `delivered_at` (conditional).
11. Free the rider (`active_delivery_id = null`).
12. Insert the `DELIVERY_COMPLETED` outbox row.

**After commit:** publish the outbox row. The completion handler only logs for now; notifications are disabled.

On any error, nothing persists and the delivery stays `PICKED_UP`, so the call can be retried.

## 7. Failure handling (M1)

Refund is v2, so no failure path moves money back:

- **`FAILED`.**
  - The rider calls `fail` from `PICKED_UP` with a `note`.
  - The delivery becomes `FAILED`, the order stays `COMMUTING`, escrow stays `HELD`, and a critical alert is logged.
  - **There is currently no API exit from this state** (§13).
- **Cook cancel** (§6.2). Order and delivery become `CANCELLED`, stock is restored, escrow stays `HELD`.
- **No rider found after 5 cycles.** The delivery returns to `PENDING_DISPATCH` with a critical alert; the order stays `AWAITING_PICKUP`. Recovery is manual.
- **No pre-pickup rider drop or reassignment.** An assigned rider who goes silent before pickup is only recoverable by the cook cancelling the order.

## 8. Authorization

- **Middleware chain:** `validateJwtToken, requireAuth, requireCompleteProfile` plus a role guard. `/cook/*` uses `ensureUserIsACook`; `/rider/*` uses `ensureUserIsARider` (403 for other roles).
- **Actor source:** every actor id comes from the JWT (`req.userId`), never the body.
- **Ownership:**
  - cook actions filter on `cook_id`;
  - rider actions filter on `assigned_rider_id` or `offer.rider_id`;
  - another user's resource returns 404.
- **Conflict of interest:** dispatch never offers a delivery to its own cook or customer.
- **Offer view before accepting:** `GET /v1/rider/offers/current` returns only the delivery id, status, pickup coordinates and fee — no customer or cook ids, no drop-off.
- No admin endpoints in M1.

## 9. Idempotency

| Layer                       | Guard                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Delivery creation           | `UNIQUE(order_id)` + `ON CONFLICT DO NOTHING`                                                              |
| Escrow hold / cook earning  | `UNIQUE(wallet_id, reference_id, reason)` + `ON CONFLICT DO NOTHING`                                       |
| Order `PAID`                | conditional `WHERE status='PENDING'`                                                                       |
| Preparing / ready / cancel  | conditional status updates; a repeat call returns the current order                                        |
| One live offer per delivery | partial unique index on `delivery_offers(delivery_id) WHERE outcome='PENDING'`                             |
| Accept                      | conditional updates under the delivery lock; a repeat accept returns the delivery                          |
| Decline                     | conditional update; a repeat decline is a no-op                                                            |
| Dispatch jobs               | no-op unless `OFFERING`, no live offer, and the job's expected cycle matches                               |
| Rider transitions           | conditional `WHERE status = :from`; a repeat call returns the current state                                |
| Completion                  | `COMPLETED` short-circuits before and inside the lock                                                      |
| Outbox                      | `jobId = outbox.id`; `markPublished` is conditional on `PENDING`; consumers are idempotent (at-least-once) |

## 10. Concurrency control

- **Transitions:** every state transition is a conditional `UPDATE ... WHERE <expected state>` checked by `affected`, never read-compare-write.
- **Lock order — `deliveries` row first, then `orders`.** This holds for accept, dispatch, backoff, cook-ready, cook-cancel, picked-up and completion. Decline and expiry are single-statement updates on the offer row. No two of these transactions can deadlock on each other.
- **Stock:** writers (`reserveInventory`, `releaseInventory`) touch meal rows in `mealId` order.
- **Customer cancel and the expiry sweep:** they move an order out of `PENDING` conditionally and release stock in the same transaction only when that update applied. A concurrently settling payment keeps its `PAID` order and its stock.
- **Wallets:** balances change only through parameterised atomic SQL (`balance ± :amount`) in the same transaction as the ledger legs. `debitBalance` refuses non-positive amounts.
- **Offer timestamps** use the DB clock, the same clock accept's `expires_at > now()` uses.
- **Queue writes happen outside Postgres transactions.** Every queue write is either enqueued before the row it serves exists (offer expiry), or after commit with a DB-side backstop (relay, recovery sweep).

## 11. Failure and reconciliation

- **Ledger write fails mid-completion** → full rollback; the delivery stays `PICKED_UP` and the call can be retried.
- **Outbox row not yet published at crash** → the relay picks it up within 10s.
- **Lost queue write in the offer loop** (expiry, decline follow-up, backoff re-arm) → the recovery sweep repairs it within about 30–90s.
- **Delivery-queue jobs** retry 5× with exponential backoff; every handler is re-entrant.
- **`ESCROW_MISMATCH`** → a books-integrity incident. The delivery is deliberately left at `PICKED_UP` rather than settled incorrectly.
- **Not swept:**
  - deliveries back in `PENDING_DISPATCH` after 5 cycles;
  - `ASSIGNED` deliveries whose rider never progresses;
  - `FAILED` deliveries.

  All three need a human.

## 12. Observability

Logs prefixed `critical:` are the ops alerts:

- delivery failed;
- no rider after all cycles;
- no pickup location;
- wallet missing at completion;
- escrow mismatch;
- failure to schedule the repeatable jobs.

Sweep recoveries log at `warn`. All logs carry delivery/order/offer ids, never PII.

## 13. Open questions (business/product decisions)

1. **A `FAILED` delivery has no exit.** The order stays `COMMUTING`, and cook-cancel only accepts pre-pickup deliveries. After `FAILED` there is no API path at all, and the customer's money stays in escrow. Decide one of:
   - (a) allow cook-cancel from `FAILED` (order `COMMUTING → CANCELLED`, still no refund);
   - (b) add an ops/admin action;
   - (c) accept manual DB intervention for M1.
2. **Cancel and failure without refund.** A customer-visible "cancelled" order with no refund is a support and trust risk until v2. It covers cook cancel, `FAILED` and no-rider-found. Decide the operational handling (manual ops refund? block post-payment cancel?) and the customer messaging before real cooks use it.
3. **The 24h cook-cancel rule** (`cook_availability.md` §5) is not enforced until orders carry a `delivery_date`. The other open questions in `cook_availability.md` also remain.
4. **Failed-attempt fee, redelivery window, dispute window** — revisit with v2.
5. **Offer TTL, radii, cycle cap, backoff, sweep thresholds** (25s / 3–6–10 km / 5 cycles / 60s / 30–90s) — unvalidated defaults.
6. **Vanished-rider watchdog and reassignment.** An assigned rider who goes dark before pickup is unrecoverable in M1 short of a cook cancel. Is that acceptable for launch, or does M1 need a manual admin-reassign endpoint?
7. **Location proof before `COMPLETED`.** `complete` trusts the rider's self-report. A geofence against `dropoff_*` would reduce early "completed" marks, but it needs decisions on radius, mismatch handling and GPS staleness. It also needs drop-off to be the real delivery address, not the profile location (§2.4). Likely paired with Milestone 3 real-time location.
8. **Rider online state is a manual toggle.** A rider who closes the app still shows as `online` and gets offers they'll never see (see Milestone 3).
9. **Failure reason capture.** `deliveries.note` is free text, required only on `FAILED`. Should cook-cancel also capture a reason? Would a structured reason code serve metrics better?
10. **`order.md` is stale.** It only describes the customer's pre-payment cancel. Update it for the cook-cancel of paid orders and the new order statuses driven by delivery.
11. **Migration.** The schema in §4 and the float → numeric money columns ship as a migration that has not been generated yet (`pre-testing-checklist.md` §2).

## 14. Roadmap

- **Milestone 2** — refund flow (unblocks cancel / no-rider / failure / dispute), reversal, reconciliation job, batch cook payout release (consumes `pending_balances`).
- **Milestone 3** — Redis GEO (swaps `findCandidateRiders`), SSE customer tracking, rider socket and push offers, vanished-rider watchdog. It also adds automatic online detection: `online` would be derived from connection state plus a fresh location ping, instead of the manual toggle.
- **Milestone 4** — redelivery flow, failed-handoff refund policy, dispute-rate monitoring, risk-scored withdrawal, admin reassign/reverse endpoints.

## Appendix — glossary

- **Escrow hold** — the `pending_balances` row recording that a customer's paid-in funds for an order are held pending delivery outcome.
- **Cook earning pending** — the `pending_balances` row recording that a cook's completed-delivery credit is not yet eligible for external payout.
- **Outbox** — a table written in the same transaction as the state change it announces, relayed to BullMQ after commit.
- **Dispatch cycle** — one full 3→6→10 km pass of the offer loop; "already offered" exclusion is per cycle.
- **Completion** — the rider's "delivered" transition; the only trigger that moves escrow to the cook, rider and platform wallets.

## Appendix — endpoints

| Method + path                                                 | Guard | Controller                |
| ------------------------------------------------------------- | ----- | ------------------------- |
| `POST /v1/cook/orders/:orderId/preparing`                     | cook  | `markOrderPreparing`      |
| `POST /v1/cook/orders/:orderId/ready`                         | cook  | `markOrderReady`          |
| `POST /v1/cook/orders/:orderId/cancel`                        | cook  | `cookCancelOrder`         |
| `POST /v1/rider/availability` `{online, latitude, longitude}` | rider | `updateRiderAvailability` |
| `GET /v1/rider/offers/current`                                | rider | `getCurrentOffer`         |
| `POST /v1/rider/offers/:offerId/accept`                       | rider | `acceptOffer`             |
| `POST /v1/rider/offers/:offerId/decline`                      | rider | `declineOffer`            |
| `POST /v1/rider/deliveries/:deliveryId/at-cook`               | rider | `markAtCook`              |
| `POST /v1/rider/deliveries/:deliveryId/picked-up`             | rider | `markPickedUp`            |
| `POST /v1/rider/deliveries/:deliveryId/fail` `{note}`         | rider | `failDelivery`            |
| `POST /v1/rider/deliveries/:deliveryId/complete`              | rider | `completeDelivery`        |

All routes are behind `validateJwtToken, requireAuth, requireCompleteProfile`.
