# Cart System

| | |
| --- | --- |
| Status | Built; drift and gaps in §2 |
| PRD | `product-requirement-documents/04-cart.md` |
| Code | Backend: `controllers/carts`, `routes/v1/carts`, `models/{cart,cartItem}`. Web: `web/src/store/cartSlice.ts`, `web/src/store/cartMiddleware.ts`, `web/src/store/api/cartApi` |

### 1. Summary

The cart is **client-authoritative, server-persisted**: the client store applies every edit optimistically, queues it, and flushes a batched `PATCH /cart/update` after a 5-second debounce (immediately on clear, and via a keep-alive request on tab hide). The server is an eventually-consistent mirror that validates each line against current stock, clamps quantities to what's left, and returns human-readable reasons for anything it changed or refused. One cart per user, created lazily. Prices are never stored in the cart; they are read live and snapshotted only at checkout. Trade-off accepted: instant UI at the cost of stock conflicts being surfaced after the fact, not at click time.

#### 1.2 Goals & Non-Goals

**Goals**
- Edits render in < 100 ms regardless of network.
- No edit lost across refresh, tab close or a failed sync.
- Server never stores a quantity above remaining stock or a line for a non-existent meal.
- Every server-side adjustment is reported back so the client can reconcile.

**Non-goals**
- Price lock in the cart (checkout snapshots prices — `order.md`).
- Guest carts.
- Stock reservation at add time (reservation happens at checkout).
- Cook-availability gating in the cart (planned at checkout — `cook_availability.md`).

### 2. Background

**What exists today**
- `PATCH /v1/cart/update {items: [{mealId, quantity ≥ 0}]}` (non-empty array). Server flow: caller must be `CUSTOMER` → `verifyMealIsOrderable(items)` loads meals and classifies each line `ACCEPTED | PARTIAL | REJECTED` → per-customer redlock `cart:update:<customerId>` (409 if held) → get-or-create cart → apply every line in parallel → return `{ response: string[] }` (reasons).
- `GET /v1/cart` → `{ items, total }` (total from live `meal.price`).
- `GET /v1/cart/meal/:mealId` → the line; 404 if not in cart; meal missing → `RouteError` default status.
- Client: optimistic reducer validates against `meal.remainingOrders`; middleware mirrors `pendingItems` to `localStorage`, debounces 5 s (`SYNC_DELAY_MS`), marks synced on 2xx, keeps entries for retry on failure; `pagehide`/`visibilitychange` sends a `keepalive` fetch; hydration from `GET /cart` happens once and local pending values win.

**Current state vs design (verified 2026-10-20)**

| # | Issue | Evidence | Severity |
| --- | --- | --- | --- |
| C1 | **Can't remove a sold-out meal.** A line with `quantity: 0` for a meal whose `remaining_orders <= 0` is classified `REJECTED` and skipped, so the stale line stays in the cart forever. | `verifyMealIsOrderable` checks stock before honouring a removal | High |
| C2 | One unknown `mealId` throws `InternalError` → **500 for the whole batch**, so the client retries the poisoned batch forever. | `verifyMealIsOrderable` | High |
| C3 | Per-line DB errors are logged and swallowed; the response is still 200 and the reason list doesn't mention them. | `updateCartItems` catch block | Medium |
| C4 | Client ignores the `response` reasons and marks all lines synced even when the server clamped or rejected them. | `cartMiddleware.ts` | Medium |
| C5 | Concurrent flush from two devices → 409 from the redlock; client treats it as failure and retries (acceptable) but could thrash. | — | Low |
| C6 | The previous spec stated stock checks were disabled server-side; they are now enforced (clamp). | — | Doc drift, fixed here |

### 3. Requirements & Constraints

**Functional:** PRD 4 — CART-FR-1…10.

**Non-functional**

| Concern | Target |
| --- | --- |
| UI latency | Optimistic update < 100 ms |
| Sync cadence | ≤ 1 write per 5 s per active user (debounce); immediate on clear and tab hide |
| `PATCH /cart/update` | p95 < 300 ms for ≤ 20 lines |
| `GET /cart` | p95 < 200 ms |
| Consistency | Eventual between client and server; server never exceeds stock at write time (not reserved) |
| Durability | Unsynced edits survive refresh via `localStorage` |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  U[User] --> UI[React UI]
  UI --> SL[cartSlice - optimistic state]
  SL --> MW[cartMiddleware - debounce, localStorage, keepalive]
  MW -->|PATCH /cart/update| API[carts route]
  API --> AUTH[validateJwtToken + requireAuth]
  AUTH --> CTL[carts controller]
  CTL --> LK[(Redis lock cart:update:id)]
  CTL --> PG[(carts, cart_items, meals)]
```

| Component | Responsibility |
| --- | --- |
| `cartSlice` | Source of truth for the UI: `items`, `pendingItems` (unsynced, 0 = removal), `errors` per meal, `hydrated` |
| `cartMiddleware` | Persist pending edits, debounce/flush, mark synced, apply server reasons (proposed) |
| `carts` controller | Validate role and stock, serialise per customer, upsert/delete lines, report adjustments |
| `verifyMealIsOrderable` | Pure-ish classifier: line + meal → `ACCEPTED/PARTIAL/REJECTED` + accepted quantity + reason |

Sync from the user's perspective (optimistic), async to the server (debounced).

#### 5.2 Data model

**Client**
```
CartState { items: CartItem[]; pendingItems: Record<mealId, qty>; errors: Record<mealId, string>; hydrated: boolean }
CartItem  { mealId; meal: MealType; quantity }
```

**Server**
```
carts       id, user_id UNIQUE, created_at, updated_at
cart_items  id, cart_id FK (cascade), meal_id FK (cascade), cook_id (snapshot of meal.cook_id), quantity int
            UNIQUE(cart_id, meal_id), INDEX(meal_id), INDEX(cook_id)
```

- No price, date or availability snapshot on lines; `cook_id` is snapshotted for per-cook checkout grouping.
- **Proposed:** `CHECK (quantity > 0)` — a zero-quantity line should be deleted, never stored.

#### 5.3 Interfaces / API

All routes: `validateJwtToken, requireAuth`; `customerId = req.userId`.

| Method + path | Request | Success | Errors |
| --- | --- | --- | --- |
| `PATCH /v1/cart/update` | `{items: [{mealId, quantity: int ≥ 0}]}`, 1..50 lines (proposed max) | 200 `{ results: [{ mealId, status: APPLIED\|CLAMPED\|REJECTED\|REMOVED, quantity, reason? }] }` (proposed; today `{ response: string[] }`) | 400 validation / not a customer; 409 update in progress |
| `GET /v1/cart` | — | 200 `{ items: CartItem[], total: string }` | 401 |
| `GET /v1/cart/meal/:mealId` | — | 200 cart line | 404 not in cart; 404 meal not found (proposed, today default status) |

**Proposed per-line results** (fixes C2–C4): unknown meal → `REJECTED, reason "meal no longer exists"` and the line is deleted if present; DB error on a line → `REJECTED, reason "try again"`; the request never 500s for one bad line. The client reconciles its state from `results`.

#### 5.4 Key flows

**Debounced sync (happy path)**

```mermaid
sequenceDiagram
  actor U as User
  participant S as cartSlice
  participant M as cartMiddleware
  participant A as PATCH /cart/update
  participant C as controller
  participant DB as Postgres
  U->>S: + / −
  S-->>U: updated instantly
  S->>M: action
  M->>M: mirror pendingItems to localStorage, reset 5s timer
  M->>A: {items}
  A->>C: updateCartItems
  C->>DB: load meals, classify
  C->>C: acquire cart:update:<id>
  C->>DB: per line: insert / update / delete
  C-->>M: results
  M->>S: markSynced + apply CLAMPED/REJECTED (proposed)
```

**Server line rules (proposed final form)**

| Line | Meal state | Action |
| --- | --- | --- |
| qty = 0 | any (including missing or sold out) | delete line if present → `REMOVED` (fixes C1) |
| qty > 0 | missing | delete line if present → `REJECTED` |
| qty > 0 | customer is the cook | `REJECTED` "can't order your own meal" |
| qty > 0 | remaining = 0 | delete line if present → `REJECTED` "out of stock" |
| qty > remaining | — | upsert `remaining` → `CLAMPED` "Only N left" |
| otherwise | — | upsert qty → `APPLIED` |

**Hydration:** once per session, `GET /cart` → for each server line, a pending local quantity overrides it.

**Tab hide:** cancel timer, `fetch(PATCH, keepalive: true)`, clear pending optimistically.

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Network down | Fetch error | Edits unsynced | Kept in `pendingItems` + localStorage; next flush retries |
| Unknown meal in batch (C2) | — | Today: 500 and infinite retry | Per-line `REJECTED` |
| Sold-out meal can't be removed (C1) | — | Stale line | Removal bypasses stock checks |
| Two devices flush concurrently | 409 | One flush delayed | Client retries after debounce |
| Stock changes after sync | — | Checkout rejects | Checkout re-validates (`order.md`); client shows error |
| Keep-alive request fails on tab close | Not observable | Last edit lost | Accepted; pending cleared optimistically (could keep until next load) |
| Two concurrent inserts of the same meal | UNIQUE(cart_id, meal_id) | One fails | Upsert helper; lock serialises per customer |
| Meal deleted | FK cascade | Line disappears | — |

### 6. Modules & test plan

| Module | Tests |
| --- | --- |
| `verifyMealIsOrderable` / line classifier | Table-driven over the rules in §5.4 (unit, no DB) |
| `cartSlice` reducers | add over stock blocked; setQuantity; remove; hydrate merges pending; idempotent hydrate (unit) |
| `cartMiddleware` | Debounce timing, immediate flush on clear, localStorage mirror, keep failed entries, apply server results (unit with fake timers) |
| `updateCartItems` | Role guard; lock 409; insert/update/delete; never 500 on one bad line (integration) |

### 7. Open questions

1. Should cart contents be cached on the client at all (`web/note.txt`)?
2. Notify the customer when a cart meal's price changes before checkout?
3. Max lines per request / per cart.
