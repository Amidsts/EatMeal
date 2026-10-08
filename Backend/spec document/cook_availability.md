# Cook Availability (replaces per-meal `availableDate`/`orderDeadline`)

## 1. Scope

**In:** a cook declares a single "next cooking date" — the date they will next cook and deliver orders. This date becomes the **delivery date** for every order placed against any of that cook's meals before its order deadline. Meals stop carrying their own `availableDate`/`orderDeadline`/`nextAvailableDate` — those move to the cook level, one active window at a time.

**Out:** multiple concurrent cooking windows per cook (a cook has exactly one upcoming window; they can't open a second one until the first has passed or been explicitly replaced — open question, §7). Per-meal availability overrides (a meal opting out of the cook's current window) — not supported, a meal is orderable whenever the cook has an open window.

**Why:** today, `checkStockAvailability`/`verifyMealIsOrderable` (`controllers/carts/util_cart.ts`) checks each meal's own `availableDate`/`orderDeadline` independently — two meals from the same cook could have different delivery dates, which doesn't match how a cook (per your instruction) actually operates: they cook and deliver everything for a given day together, and a rider is dispatched once, per §3's cook-ready trigger in `delivery.md`. It also gives the delivery flow (the reassignment open question in `delivery.md` §13.6, and the new cancellation rule below) something concrete to measure "a day before delivery" against, which didn't exist before.

## 2. Data model

**`cook_availability`** — one row per window a cook has ever declared, immutable once created (never updated in place — a new window is a new row, same principle as `payments`/`wallet_funding` never being mutated after creation).

```
- id: uuid
- cook_id: uuid
- delivery_date: timestamp with time zone   -- the date the cook will cook & deliver
- order_deadline: timestamp with time zone  -- must be < delivery_date; last moment an order can be placed against this window
- status: OPEN | CLOSED                     -- CLOSED once delivery_date has passed, or the cook opens a new window early (§7)
- created_at / updated_at
```

`UNIQUE` partial index: at most one `OPEN` row per `cook_id` at a time (`WHERE status = 'OPEN'`) — the DB-level guard against a cook accidentally (or concurrently) opening two windows.

**`orders`** gains:
```
- cook_availability_id: uuid   -- snapshot of which window this order was placed against
- delivery_date: timestamp with time zone   -- snapshot of cook_availability.delivery_date at order creation, so a later window change never retroactively moves an already-placed order's date
```

**`meals`** loses `available_date` and `order_deadline` (code done — Joi schema, `addMeal` params, entity columns, and the `verifyMealIsOrderable` checks removed; DB migration to actually drop the columns not generated yet per standing instruction — flagged in Open questions). `next_available_date` has also been removed from the entity (code only; the column drop is part of the same pending migration). Until the `cook_availability` table below exists, a meal is orderable purely by existing and having stock (`remainingOrders > 0`) — there is currently no time-based gate at all; *when* it can be ordered will be governed by its cook's current `cook_availability` row once that ships.

## 3. Flow

1. **Cook declares a window.** `POST /cook/availability {deliveryDate, orderDeadline}`. Validates `orderDeadline < deliveryDate` and both are in the future. Guard: the cook has no existing `OPEN` row (§7 covers replacing one early).
2. **Checkout validation** (`verifyMealIsOrderable`, replacing its current per-meal date checks): resolve the meal's cook's current `OPEN` `cook_availability` row. No open row, or `now > order_deadline` → reject ("this cook isn't taking orders right now" / "order deadline has passed"), same error-aggregation shape the function already has.
3. **Order creation** (`createOrder`) snapshots `cookAvailabilityId` and `deliveryDate` from that row onto the order, in the same transaction as today's stock reservation.
4. **Window closes** once `delivery_date` passes (a sweep, mirroring `releaseExpiredOrderInventory`'s pattern) or once the cook opens a new one — out of scope to build in this change unless you want it now (§7).

## 4. Interaction with `order.md` and `delivery.md`

- `order.md`'s checkout flow (§2) now resolves availability at the **cook** level instead of the meal level — its step 2 validation changes from "each meal is still within its `availableDate`/`orderDeadline`" to "the cook has an open availability window with `orderDeadline` not yet passed."
- The order's `deliveryDate` is what the new cancellation rule below measures against, and what `delivery.md`'s cook-ready trigger (§6.1c) is understood to be preparing food *for* — the cook marking "ready" is expected to happen on/around this date, though nothing in this spec enforces that timing yet (open question, §7).

## 5. New order-cancellation rule (extends `order.md`)

Per your instruction, this **replaces/extends** `order.md`'s existing `cancelOrder` (currently: only `PENDING`, i.e. pre-payment, cancellable by the customer):

- **A `PAID` order can be cancelled by the cook only**, and only while `now < order.deliveryDate − 24h`. Attempting it within the 24h window, or as any other actor, is rejected — `RouteError`, 400.
- **Why 24h, why cook-only:** your instruction — prevents last-minute disappointment for a customer expecting delivery that day, and keeps the decision with the party who actually knows whether they can fulfil it (stock, capacity), not the customer second-guessing a paid order.
- **This does not yet refund the customer.** Cancelling a `PAID` order flips `orders.status = CANCELLED`, but escrow (`ESCROW_HOLD` pending-balance row, per `delivery.md` §4.3) is **not** released or reversed by this action — the refund flow is v2, same gap already flagged in `delivery.md` §13.2 (cancel and failure without refund). This is a real product gap worth restating plainly: a cook could cancel a paid order today and the customer's money would sit un-refunded in escrow with no automated path back, until v2 ships. Needs explicit sign-off before this rule goes live for real cooks — see §7.
- **A cancelled order cancels its delivery** (your instruction). If a `Delivery` row exists for the order (any status from `PENDING_DISPATCH` through `AT_COOK`) it moves to `CANCELLED`, **terminal, no re-dispatch** — distinct from the existing pre-pickup `CANCELLED → OFFERING` re-dispatch branch in `delivery.md` §7, which is for an operational rider/cook drop, not an actual order cancellation. **This reuses the same `DeliveryStatus.CANCELLED` value for two different meanings** (recoverable operational drop vs. terminal order-cancel) — flagged explicitly in `delivery.md`'s update below; worth deciding whether that's acceptable or whether the order-cancel path needs its own terminal state.
- **If the rider already has the food** (`PICKED_UP` or later), this cancellation path does not apply — `now < deliveryDate − 24h` should already preclude this in practice (pickup only happens close to/at the delivery date), but the guard should explicitly reject cancelling a `PICKED_UP`/`COMPLETED` delivery's order regardless, as a defensive backstop.

## 6. Concurrency & idempotency

- `UNIQUE ... WHERE status='OPEN'` on `cook_availability` stops a double-submit from opening two windows.
- Order cancellation: conditional `UPDATE orders SET status='CANCELLED' WHERE id=:id AND status='PAID'` — a retried/double-tap cancel is a safe no-op once the first succeeds. The paired delivery cancel happens in the same transaction.
- Checkout's availability check should be part of the same read used for order creation (no separate stale read-then-trust), same principle as stock's conditional reservation.

## 7. Open questions

1. **This cancellation rule leaves escrow unrefunded (see §5).** Needs explicit sign-off before it ships — a cook-facing "cancel" button that doesn't return the customer's money is a real support/trust risk, not just a technical gap.
2. **`DeliveryStatus.CANCELLED` now means two different things** (operational re-dispatch vs. terminal order-cancel) — decide whether to split this into two distinct states (e.g. `CANCELLED` vs. `TERMINATED`) before implementation, or accept the overload with a discriminating field.
3. **Replacing an `OPEN` window early** (cook wants to change their declared date before it passes) — not specced; either block it while any order references the current window, or require closing/cancelling those orders first. Needs a decision.
4. **A sweep to auto-`CLOSE` a window once `delivery_date` passes** — not built here; needed so `verifyMealIsOrderable` doesn't have to compute "is this window still valid" from `delivery_date` on every read indefinitely.
5. **Should the cook's "ready" signal (`delivery.md` §6.1c) be blocked/warned if called well before or after the declared `deliveryDate`?** Not enforced in this spec.
6. **Migration** for `cook_availability`, `orders.cook_availability_id`/`delivery_date`, and dropping `meals.available_date`/`order_deadline` (code no longer references them) — designed here, not generated yet, per standing instruction.
