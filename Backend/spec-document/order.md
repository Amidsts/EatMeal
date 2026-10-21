# Order System — Checkout, Lifecycle, Cancellation, Expiry

| | |
| --- | --- |
| Status | Built; drift and gaps in §2 |
| PRD | `product-requirement-documents/05-orders-and-checkout.md` |
| Code | `controllers/orders` (`createOrder`, `getOrders`, `getOrder`, `cancelOrder`, `markOrderPreparing`, `releaseExpiredOrderInventory`), `controllers/orders/util_order.ts`, `routes/v1/orders`, `workers/orders.ts`, `models/{orders,order_items}` |
| Related | `order_payment.md` (paying), `delivery.md` (ready → delivered), `cook_availability.md` (windows, 24 h rule), `cart.md` |

### 1. Summary

Checkout is **per cook**: one order is created from a customer's cart lines for a single cook, in one transaction that atomically reserves portions (conditional decrement), snapshots item names and prices, computes fees and removes those lines from the cart. The order then has 15 minutes to be paid from the wallet; a repeatable sweep expires unpaid orders and returns their portions. After payment, the cook drives `PREPARING` and `AWAITING_PICKUP`, and the delivery system drives `COMMUTING` and `DELIVERED`. Trade-off accepted: reserving stock at order creation (not at payment) guarantees the customer their portions during the payment window, at the cost of portions being held by abandoned checkouts until the sweep.

#### 1.2 Goals & Non-Goals

**Goals**
- Never oversell a meal, under any concurrency.
- An order's amounts never change after creation.
- Unpaid orders release their portions within 20 minutes of creation.
- Each status has exactly one writer (cook actions, payment, delivery, sweep).

**Non-goals**
- Multi-cook single payment (each order is paid separately).
- Pickup/self-collect (`delivery_option` is `delivery` only).
- Distance-based delivery fee (flat ₦500).
- Customer cancel after payment (cook only — `cook_availability.md`).
- Refunds (`refund.md`, not yet written).

### 2. Background

**Lifecycle today**

```
PENDING ──pay──▶ PAID ──cook preparing──▶ PREPARING ──cook ready──▶ AWAITING_PICKUP ──rider picked up──▶ COMMUTING ──rider complete──▶ DELIVERED
PENDING ──deadline passed (sweep)──▶ EXPIRED
PAID | PREPARING ──cook cancel (before dispatch)──▶ CANCELLED
```

`OrderStatus` = `PENDING | PAID | PREPARING | AWAITING_PICKUP | COMMUTING | DELIVERED | CANCELLED | EXPIRED`. The earlier spec's `AWAITING_PAYMENT`/`PROCESSING` values no longer exist.

**Fees** (`util_order.ts`): `subTotal = Σ unit_price × qty`; `serviceFee = 10% of subTotal`, half-up to 2 dp; `deliveryFee = ₦500` fixed; `total = subTotal + serviceFee + deliveryFee`.

**Current state vs design (verified 2026-10-20)**

| # | Issue | Evidence | Severity |
| --- | --- | --- | --- |
| O1 | **Cancel has no ownership check.** `validateOrderCancellation` loads the order by id only; any allow-listed user can cancel any order. | `util_order.ts` | High |
| O2 | **Cancel allow-list is broken by default.** `USERS_ALLOWED_TO_CANCEL_ORDER` defaults to `[CUSTOMER, COOK]` (role names) but is compared against `userId`, so nobody can cancel unless the flag lists user ids. | `util_order.ts` | High |
| O3 | Cancel route `PATCH /orders/cancel/:orderId` sits before the cook guard, so customers reach it (then fail O2). Intended: cook only. | `routes/v1/orders` | Medium |
| O4 | Cancel doesn't cancel the `PENDING_DISPATCH` delivery row created at payment; it stays and could later be dispatched if "ready" is called. | `cancelOrder` | Medium |
| O5 | Cancelled paid orders aren't refunded — escrow stays `HELD`. | `cancelOrder` logs a warning | High (product) |
| O6 | Expiry sweep runs every 15 min, so an order can stay `PENDING` (holding stock) for up to 30 min. | `workers/queues/orderQueue.ts` | Low |
| O7 | No customer cancel of an unpaid `PENDING` order (earlier spec had one). | — | Low |
| O8 | Only `CUSTOMER` role can order (cooks/riders can't buy) — single-role model. | `createOrder` | Product decision |
| O9 | Cook actions live at `/orders/prepare/:id`, `/orders/ready/:id`; `delivery.md` placed them at `/cook/orders/:id/*`. | routes | Doc drift |

### 3. Requirements & Constraints

**Functional:** PRD 5 — ORD-FR-1…16.

**Non-functional**

| Concern | Target |
| --- | --- |
| Checkout latency | p95 < 500 ms for ≤ 20 lines |
| Oversell | 0, guaranteed by conditional `UPDATE meals … WHERE remaining_orders >= :qty` |
| Expiry | Unpaid orders `EXPIRED` within `deadline + 5 min` (sweep every 5 min, proposed) |
| Atomicity | Reserve + order + items + cart removal in one transaction |
| Money | Exact decimal (`utils/money.ts`); amounts snapshotted |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  C[Customer] -->|POST /orders| OC[orders controller]
  OC --> CART[(cart_items)]
  OC --> MEAL[(meals - conditional reserve)]
  OC --> ORD[(orders, order_items)]
  C -->|POST /orders/payment| PAY[payOrder - order_payment.md]
  K[Cook] -->|preparing / ready / cancel| OC
  OC -->|ready| DEL[delivery - delivery.md]
  SW[Worker OrderExpiry] -->|expire PENDING past deadline| ORD
```

| Component | Responsibility |
| --- | --- |
| `createOrder` | Validate roles, gather cook's cart lines, check stock, compute totals, transactional reserve + create + clear |
| `checkStockAvailability` | All-or-nothing pre-check using the cart classifier; reports every problem meal at once |
| `reserveInventory` / `releaseInventory` | Conditional decrement / increment in `mealId` order (deadlock avoidance) |
| `computeOrderTotals` | Pure fee calculation |
| `releaseExpiredOrderInventory` | Sweep: conditional `PENDING → EXPIRED` + release, per order |
| Cook actions | `markOrderPreparing`, `markOrderReady` (in delivery controller), `cancelOrder` |

#### 5.2 Data model

```
orders
  id, customer_id, cook_id, status OrderStatus, delivery_option 'delivery',
  delivery_fee, service_fee, sub_total, total  numeric(100,6), currency NGN,
  delivery_address varchar (defaults to customer's saved location text),
  dispatcher_id uuid NULL (rider, set on accept), delivered_at, deadline (created_at + 15 min)
  PLANNED: cook_availability_id, delivery_date (cook_availability.md)
  PROPOSED: INDEX(status, deadline), INDEX(customer_id, created_at), INDEX(cook_id, status)

order_items                    -- snapshot, never updated
  id, order_id, meal_id, product_name, unit_price, quantity, sub_total
```

**Status writers**

| Transition | Writer | Guard |
| --- | --- | --- |
| → PENDING | `createOrder` | — |
| PENDING → PAID | `payOrder` | `WHERE status = 'PENDING'` |
| PENDING → EXPIRED | sweep | `WHERE status = 'PENDING'` |
| PAID → PREPARING | cook | `WHERE status = 'PAID' AND cook_id` |
| PAID/PREPARING → AWAITING_PICKUP | cook ready | `WHERE status IN (...) AND cook_id` |
| AWAITING_PICKUP → COMMUTING | rider picked up | `WHERE status = 'AWAITING_PICKUP'` |
| COMMUTING → DELIVERED | completion | `WHERE status = 'COMMUTING'` |
| PAID/PREPARING → CANCELLED | cook cancel | `WHERE status IN (...) AND cook_id` (proposed) |

#### 5.3 Interfaces / API

Router chain: `validateJwtToken, requireAuth, requireCompleteProfile`; cook routes add `ensureUserIsACook`.

| Method + path | Actor | Request | Success | Errors |
| --- | --- | --- | --- | --- |
| `POST /v1/orders` | customer | `{cartId, cookId, deliveryOption?: 'delivery', deliveryAddress?}` | 201 order with items | 404 cart not yours; 400 no items for cook / not a cook / not a customer / stock reasons (joined) |
| `GET /v1/orders` | customer | `?count=1..100` (default 10) | 200 orders | — |
| `GET /v1/orders/:orderId` | customer | — | 200 order | 404 |
| `POST /v1/orders/payment` | customer | `{orderId}` | 200 | see `order_payment.md` |
| `POST /v1/orders/prepare/:orderId` | cook | — | 200 order | 404 not yours; 400 not PAID |
| `POST /v1/orders/ready/:orderId` | cook | — | 200 | see `delivery.md` |
| `PATCH /v1/orders/cancel/:orderId` | **cook (proposed: move behind cook guard)** | — | 200 | 404 not yours; 400 not cancellable / dispatch started |

**Proposed moves:** cook actions to `/v1/cook/orders/:orderId/{preparing,ready,cancel}` (the `/cook` router already has the guard chain) with the old paths kept as aliases for one release. Add `GET /v1/cook/orders?status=` for the cook's queue.

#### 5.4 Key flows

**Checkout**

```mermaid
sequenceDiagram
  participant C as Customer
  participant O as createOrder
  participant DB as Postgres
  C->>O: {cartId, cookId, deliveryAddress?}
  O->>DB: load customer, cook (roles)
  O->>DB: cart owned by caller? lines for cookId
  O->>O: checkStockAvailability (all problems in one 400)
  O->>O: computeOrderTotals
  O->>DB: BEGIN
  loop lines sorted by mealId
    O->>DB: UPDATE meals SET remaining = remaining - q WHERE id AND remaining >= q
  end
  Note over O,DB: any affected = 0 → ROLLBACK, 400 with failures
  O->>DB: INSERT orders (PENDING, deadline = now + 15m), order_items
  O->>DB: DELETE those cart_items
  O->>DB: COMMIT
  O-->>C: order
```

**Expiry sweep:** every 5 min (proposed; 15 today) → batch of `PENDING` with `deadline < now` → per order, one transaction: conditional `PENDING → EXPIRED`; if applied, release stock. A concurrently settling payment wins the conditional update and keeps its stock.

**Cook cancel (proposed final form)** — one transaction, delivery row locked first (same lock order as `delivery.md`):
1. Load order by `id AND cook_id = req.userId` → 404 otherwise (fixes O1).
2. Policy `canCookCancel(order, delivery, now)`: status `PAID | PREPARING | AWAITING_PICKUP`; delivery not `PICKED_UP`/`COMPLETED`/`FAILED`; once `delivery_date` exists, `now < delivery_date − 24 h`.
3. Delivery → `CANCELLED`; any `PENDING` offer → `EXPIRED`; assigned rider's `active_delivery_id` cleared (fixes O4).
4. Conditional order → `CANCELLED`; release stock.
5. Refund via `refund.md` when available (O5); until then log `critical: paid order cancelled without refund`.
6. Remove `USERS_ALLOWED_TO_CANCEL_ORDER` allow-list or change it to a kill-switch boolean (fixes O2).

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Two checkouts for the last portion | Conditional update `affected = 0` | Loser gets 400 | By design |
| Meal deleted between cart and checkout | `item.meal` missing | — | Reported in failures |
| Payment and expiry race | Both conditional on `PENDING` | Exactly one wins | Stock released only if expiry applied |
| Sweep down | Queue/worker monitoring | Stock held by unpaid orders | Payment still rejects after deadline (`order_payment.md`) |
| Price changed after cart add | — | Customer pays new price | Snapshot at checkout; show on review screen |
| Customer has no saved location and no address | — | Empty delivery address | Proposed: 400 `DELIVERY_ADDRESS_REQUIRED` |
| Deadlock between reservations | Ordered by `mealId` | — | Consistent lock order |

### 6. Modules & test plan

| Module | Tests |
| --- | --- |
| `computeOrderTotals` | Fee rounding (half-up 2 dp), sum invariant `sub + svc + del = total` (unit) |
| `reserveInventory` | Concurrent last-portion checkout → one success; ordered locking; rollback on partial failure (integration) |
| `releaseExpiredOrderInventory` | Expires only past-deadline `PENDING`; skips orders paid concurrently; restores stock (integration) |
| `canCookCancel` policy | Status matrix × delivery status × 24 h boundary (unit) |
| `createOrder` | Cart ownership; per-cook grouping; cart lines removed only for that cook (integration) |

### 7. Open questions

1. Refund on cancel (blocks GA) — owned by `refund.md`.
2. Customer cancel of unpaid orders — keep sweep-only?
3. Delivery fee by area (same LGA/state flat rate — `templates/note.md` TODO)?
4. Single vs additive roles (who can buy).
5. Free-text `delivery_address` vs structured/geocoded drop-off (drop-off coordinates come from profile location today).
