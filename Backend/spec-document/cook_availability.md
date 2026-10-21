# Cook Availability Windows

| | |
| --- | --- |
| Status | Proposed — not implemented (per-meal date fields already removed from code) |
| PRD | `product-requirement-documents/03-meal-catalog.md` (CAT-FR-8…10), `05-orders-and-checkout.md` (ORD-FR-13, 16) |
| Affects | `order.md` (checkout validation, delivery date, cook cancel rule), `delivery.md` (cook ready / cancel), `cart.md` (none — gating is at checkout) |
| Code touched | `controllers/carts/util_cart.ts` (`verifyMealIsOrderable` TODO), `controllers/orders`, new `models/cookAvailability`, `routes/v1/cook` (empty router today) |

### 1. Summary

A cook declares one **cooking window** at a time — a delivery date and an order deadline — and every order placed against any of their meals before the deadline is for that delivery date. The window replaces the per-meal `availableDate`/`orderDeadline` fields (already removed from the code). Checkout rejects meals whose cook has no open window or whose deadline has passed, and snapshots the window and delivery date onto the order. Trade-off accepted: exactly one open window per cook keeps the model and the cook's mental model simple, at the cost of not supporting cooks who cook on several upcoming days.

#### 1.2 Goals & Non-Goals

**Goals**
- No order can be placed for a cook outside an open window or after its deadline.
- Every order carries an immutable delivery date.
- At most one open window per cook, enforced by the database.
- Give the cook-cancel rule ("≥ 24 h before delivery") something to measure against.

**Non-goals**
- Multiple concurrent windows per cook.
- Per-meal opt-out of a window.
- Per-window portion caps (portions stay on the meal: `max_orders`/`remaining_orders`).
- Recurring/scheduled windows.

### 2. Background

- Cooks cook and deliver all orders for a given day together; a rider is dispatched per order when the cook marks it ready (`delivery.md`).
- Previously each meal had its own `availableDate`/`orderDeadline`, so two meals from one cook could have different delivery dates. Those fields, the Joi schema entries and the `verifyMealIsOrderable` checks have been **removed from code**; the DB column drop is part of the first migration.
- **Today there is no time gate at all**: a meal with stock is orderable at any time, and orders have no delivery date. `verifyMealIsOrderable` carries `// TODO: verify the meal cook's next availability`.
- Cook-only routes are mounted at `/v1/cook` with `validateJwtToken, requireAuth, requireCompleteProfile, ensureUserIsACook`, but the router has no endpoints yet.

### 3. Requirements & Constraints

**Functional:** CAT-FR-8, 9, 10; ORD-FR-13, 16.

**Non-functional**

| Concern | Target |
| --- | --- |
| Checkout overhead | One indexed lookup per distinct cook in the basket, < 10 ms |
| Consistency | Window check and order creation in the same transaction; window row locked `FOR SHARE` so a concurrent close can't slip between them |
| Time | All comparisons on DB clock (`now()`), timestamps in timestamptz; displayed in Africa/Lagos |
| Auto-close | Windows closed within 5 min after `delivery_date` passes |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  K[Cook] -->|POST /cook/availability| CA[cookAvailability controller]
  CA --> PG[(cook_availability)]
  CU[Customer] -->|POST /orders| OR[orders controller]
  OR -->|resolve open window per cook| PG
  OR -->|snapshot window id + delivery date| OD[(orders)]
  SW[Worker: window close sweep] --> PG
```

| Component | Responsibility |
| --- | --- |
| `cookAvailability` controller | Open, view, (open question) replace/close a window |
| `resolveOrderableWindow(cookId, manager)` | Deep helper used by checkout: returns the open window or throws `COOK_NOT_TAKING_ORDERS` / `ORDER_DEADLINE_PASSED` |
| Close sweep | Repeatable job in the `OrderExpiry` worker: `UPDATE … SET status = 'CLOSED' WHERE status = 'OPEN' AND delivery_date < now()` |

#### 5.2 Data model

```
cook_availability                       -- one row per window ever declared; immutable except status
  id uuid PK
  cook_id uuid
  delivery_date timestamptz
  order_deadline timestamptz            -- CHECK (order_deadline < delivery_date)
  status OPEN | CLOSED
  created_at, updated_at
  UNIQUE (cook_id) WHERE status = 'OPEN'   -- at most one open window
  INDEX (status, delivery_date)            -- close sweep

orders (+)
  cook_availability_id uuid               -- snapshot
  delivery_date timestamptz               -- snapshot; a later window change never moves a placed order

meals (−)
  available_date, order_deadline, next_available_date   -- drop (code already removed)
```

**Migration:** existing orders get `NULL` `cook_availability_id`/`delivery_date`; code treats NULL as "legacy order, 24 h rule not enforceable".

#### 5.3 Interfaces / API

All under `/v1/cook` (cook guard chain).

| Method + path | Request | Success | Errors |
| --- | --- | --- | --- |
| `POST /v1/cook/availability` | `{deliveryDate, orderDeadline}` ISO timestamps | 201 window | 400 deadline ≥ date / in the past; 400 `WINDOW_ALREADY_OPEN` |
| `GET /v1/cook/availability/current` | — | 200 window or 404 | — |
| Public: meal and cook responses gain `currentWindow: {deliveryDate, orderDeadline} \| null` | — | — | — |

Checkout (`POST /v1/orders`) gains two error cases: `COOK_NOT_TAKING_ORDERS` (400), `ORDER_DEADLINE_PASSED` (400). Order responses gain `deliveryDate`.

#### 5.4 Key flows

**Open a window:** validate `now < orderDeadline < deliveryDate` → `INSERT … status OPEN` → unique violation on the partial index → 400 `WINDOW_ALREADY_OPEN`.

**Checkout with a window**

```mermaid
sequenceDiagram
  participant C as Customer
  participant O as createOrder
  participant DB as Postgres
  C->>O: POST /orders {cartId, cookId, ...}
  O->>DB: BEGIN
  O->>DB: SELECT … FROM cook_availability WHERE cook_id AND status='OPEN' FOR SHARE
  alt none
    O-->>C: 400 COOK_NOT_TAKING_ORDERS
  else now() > order_deadline
    O-->>C: 400 ORDER_DEADLINE_PASSED
  end
  O->>DB: reserveInventory; INSERT orders (cook_availability_id, delivery_date); INSERT order_items; DELETE cart_items
  O->>DB: COMMIT
```

**Cook cancel of a paid order (extends `order.md`):** allowed only by the order's cook, only while `now() < orders.delivery_date − 24 h`, and only before rider pickup. Cancelling also cancels the delivery (terminal, no re-dispatch) and — once `refund.md` exists — refunds the customer. Until then escrow stays held (see §7.1).

**Window close:** sweep every 5 min closes windows past `delivery_date`. Checkout does not rely on the sweep (it checks `order_deadline` itself).

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Double-submit open | Partial unique index | Second rejected | 400 `WINDOW_ALREADY_OPEN` |
| Checkout races deadline | Check on DB clock inside tx | Order exactly at deadline | `now() > deadline` rejects; inclusive boundary documented |
| Cook replaces window with orders attached | — | Customers' delivery date ambiguous | Open question §7.3; orders keep their snapshot regardless |
| Sweep down | Windows stay OPEN past date | New orders blocked anyway by deadline check | Sweep is cosmetic for correctness |
| Ready marked far from delivery date | — | Food delivered on wrong day | Open question §7.5 |
| Legacy orders without delivery date | NULL | 24 h rule can't apply | Allow cook cancel pre-pickup as today |

### 6. Modules & test plan

| Module | Tests |
| --- | --- |
| Window validator | `now < deadline < date`; boundary equality; timezone (unit) |
| `resolveOrderableWindow` | none / open / deadline passed / closed (integration) |
| Cook-cancel policy `canCookCancel(order, delivery, now)` | 24 h boundary; pickup states rejected; legacy NULL date (unit) |
| Checkout snapshot | Order carries window id and date; later window change doesn't alter it (integration) |

### 7. Open questions

1. **Cook cancel leaves escrow unrefunded until `refund.md` ships** — explicit sign-off needed before real cooks can cancel paid orders.
2. `DeliveryStatus.CANCELLED` already means "operational drop, re-dispatch" in the original delivery design and "terminal order cancel" here — split into two states or add a discriminator? (Current code only uses it for terminal cancel.)
3. Replacing an open window early: block while orders reference it, or require cancelling those orders first?
4. Should a window close automatically once all meals sell out?
5. Should "ready" be blocked/warned when far from `delivery_date`?

### Pre-requisites

- First migration (new table, order columns, meal column drops).
- `routes/v1/cook` populated (also the target home of cook order actions — `order.md`).
