# Cart System — Specification

Status: Draft, reverse-engineered from the current implementation (Backend + `web` frontend).
Author: Engineering
Scope: How a customer's cart is represented, mutated, persisted, and synced between the browser and the server.

---

## 1. Overview

The cart is a **client-authoritative, server-persisted** system: the Redux store is the source of truth for what the user sees and interacts with, and the backend is treated as a slower, eventually-consistent mirror. Edits are applied to Redux instantly (optimistic), batched, and flushed to the server on a debounce timer rather than on every click. This trades strict consistency for a fast, non-blocking UI — a stock/quantity conflict is only discovered and surfaced after the fact, not blocked at click-time server-side.

One cart per user is enforced at the database level (`carts.user_id` has a unique index); a cart is lazily created on first access rather than at signup.

---

## 2. Architecture

### 2.1 High-Level Overview

```mermaid
%%{init: {'flowchart': {'curve': 'linear'}}}%%
flowchart LR

    %% Client
    U[User]
    C[Web / Mobile App]

    U --> C

    %% Client State
    C --> STATE[Client State Store]

    STATE --> SYNC[Sync Middleware]

    SYNC --> CACHE[(Local Cache)]

    %% API Layer
    SYNC --> API[Cart API]

    API --> AUTH[Auth Middleware]

    AUTH --> CART

    %% Services
    subgraph Backend Services
        CART[Cart Service]
    end

    %% Storage
    CART --> CARTDB[(Cart DB)]

    %% Validation
    CART --> MEALDB[(Meal DB)]
```

### 2.2 DB ER Diagram

```mermaid
erDiagram
    USER ||--o| CART : "owns (1:1)"
    CART ||--o{ CART_ITEM : "contains (1:Many)"
    MEAL ||--o{ CART_ITEM : "referenced by (Many:1)"
    USER ||--o{ MEAL : "cooks (Many:1)"

    USER {
        uuid id PK
        string email
        string role
    }
    CART {
        uuid id PK
        uuid user_id FK
        datetime created_at
        datetime updated_at
    }
    CART_ITEM {
        uuid id PK
        uuid cart_id FK
        uuid meal_id FK
        uuid cook_id
        int quantity
        float unit_price
        datetime available_date
    }
    MEAL {
        uuid id PK
        uuid cook_id FK
        string meal_name
        float price
        int remaining_orders
    }
```

### 2.3 Add/Remove Item Sequence Diagram

```mermaid
sequenceDiagram
    actor User
    participant UI as React UI
    participant Slice as cartSlice
    participant MW as cartSyncMiddleware
    participant API as PATCH /cart/update
    participant Ctrl as Carts Controller
    participant DB as Postgres

    User->>UI: Click +/-
    UI->>Slice: dispatch(addItem/removeItem)
    Slice->>Slice: validate against meal.remainingOrders
    Slice-->>UI: items + errors updated (optimistic)
    Slice->>MW: action passes through
    MW->>MW: mirror pendingItems to localStorage
    MW->>MW: debounce 5s (or immediate on clearCart)
    MW->>API: PATCH { items: [{mealId, quantity}] }
    API->>Ctrl: updateCartItems(customerId, items)
    Ctrl->>DB: verify meals exist
    DB-->>Ctrl: meals found
    Ctrl->>DB: insert / update / delete cart_items
    DB-->>Ctrl: success
    Ctrl-->>API: 200 { success: true }
    API-->>MW: 200 OK
    MW->>Slice: dispatch(markSynced(mealIds))
    MW->>MW: re-mirror shrunk pendingItems
```

### 2.4 Optimistic UI Flow

```mermaid
%%{init: {'flowchart': {'curve': 'linear'}}}%%
flowchart TD
    A[User Clicks +/-] --> B[Update Redux Immediately]
    B --> C[Queue mealId in pendingItems]
    C --> D[Debounce Timer 5s]
    D --> E[Send PATCH /cart/update]
    E --> F{Success?}
    F -->|Yes| G[markSynced: clear pendingItems]
    F -->|No| H[Keep pendingItems for retry]
    H --> D
```

---

## 3. Data Model

### Frontend (Redux) — `web/src/store/cartSlice.ts`

```
CartState {
  items: CartItem[]              // what's rendered
  pendingItems: Record<mealId, quantity>   // unsynced local edits (0 = pending removal)
  errors: Record<mealId, string>           // stock/validation messages, per meal
  hydrated: boolean                        // one-shot gate for server->client merge
}

CartItem {
  mealId: string
  meal: MealType                 // full meal object, embedded (not just an id)
  quantity: number
  unitPrice: number              // captured at add-time, not re-derived from meal.price
}
```

### Backend (Postgres via TypeORM)

```
carts
  id            uuid PK
  user_id       uuid, UNIQUE     -- one cart per user, enforced at DB level
  created_at
  updated_at

cart_items
  id              uuid PK
  cart_id         uuid FK -> carts.id (ON DELETE CASCADE)   -- live reference
  meal_id         uuid FK -> meals.id (ON DELETE CASCADE)   -- live reference, for display/lookup
  cook_id         uuid, nullable                            -- SNAPSHOT of meal.cookId
  unit_price      float, nullable                           -- SNAPSHOT of meal.price
  available_date  timestamptz, nullable                     -- SNAPSHOT of meal.availableDate
  quantity        int                                       -- live, mutated by add/update/remove
  created_at
  updated_at
  UNIQUE (cart_id, meal_id)      -- DB-level guard against duplicate line items
  INDEX (meal_id), INDEX (cook_id)
```

**Snapshotting is deliberate, not an oversight.** `cook_id`, `unit_price`, and `available_date` are copied from the `meals` row onto the `cart_item` the moment it's created (`Backend/src/controllers/carts/index.ts:58-65`) and are never refreshed afterward — even if the meal's price, cook, or availability window subsequently changes. `meal_id` itself stays a live FK (used to join in the current meal's image/name/stock for display), but the three snapshot fields intentionally diverge from it over time.

Why this matters:
- **Price integrity**: `getCartItems` computes `total = Σ(unit_price × quantity)` from the *stored* `unit_price`, never the live `meals.price` (`Backend/src/controllers/carts/index.ts:105-108`). A cook raising their price after a customer adds the meal doesn't retroactively change what that customer sees or is charged — the number in their cart is contractually the price at add-time.
- **Consistency with `OrderItems`**: this is the same snapshot pattern used downstream for `OrderItems.unitPrice`/`productName` (see `spec document/databaseModels.md`) — a cart item is effectively a *draft* order line, so it should behave like one from the start rather than needing a second snapshot step at checkout.
- **Known gap this creates**: because `unit_price`/`available_date` are frozen at add-time but `quantity` keeps mutating live, updating an existing line's quantity (`Backend/src/controllers/carts/index.ts:81-85`) does **not** re-snapshot price or availability — so a meal that's gone stale (price changed, or `available_date` has since passed) can silently have its quantity bumped without either value being refreshed. Whether that's the intended contract (price is locked in forever once added) or a re-sync should happen on every mutation is worth an explicit product decision — see §6.

---

## 4. Backend API

All routes are mounted at `/api/v1/cart` and require authentication (`validateJwtToken` + `requireAuth` — valid JWT **and** a complete user profile). `customerId` is derived from `req.userId`, never from the request body.

| Method  | Path                 | Body / Params                                                                | Success                                    | Notes                                                                 |
| ------- | -------------------- | ---------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------- |
| `PATCH` | `/cart/update`       | `{ items: [{ mealId, quantity }] }`, `quantity` integer ≥ 0, non-empty array | `200 { success: true }`                    | Batched upsert/remove. `quantity: 0` means remove.                    |
| `GET`   | `/cart`              | —                                                                            | `200 { items: CartItem[], total: number }` | `total` computed from snapshotted `unit_price`.                       |
| `GET`   | `/cart/meal/:mealId` | `mealId` (route param)                                                       | `200` cart item                            | 422 if meal doesn't exist, 404 if meal exists but isn't in this cart. |

### Error responses

| Scenario                                                                    | Status               | Source          |
| --------------------------------------------------------------------------- | -------------------- | --------------- |
| Missing/invalid JWT, or user missing/incomplete profile                     | 422                  | `requireAuth`   |
| Request body fails Joi schema                                               | 400                  | `validateInput` |
| Customer account not found (shouldn't happen post-auth)                     | 500                  | `getUser`       |
| `GET /cart/meal/:id` — meal doesn't exist                                   | 422                  | controller      |
| `GET /cart/meal/:id` — meal exists, not in cart                             | 404                  | controller      |
| `PATCH /cart/update` — a single item fails (e.g. race on unique constraint) | **200**, logged only | see §6 gap      |

---

## 5. Pseudocode — Core Flows

### 5.1 Add to cart (client, optimistic)

```
function addItem(meal):
    existing = items.find(i => i.mealId == meal.id)
    nextQuantity = (existing?.quantity or 0) + 1

    if meal.remainingOrders <= 0:
        errors[meal.id] = "out of stock"
        return                                # no state mutation, no sync

    if nextQuantity > meal.remainingOrders:
        errors[meal.id] = "Only N available"
        return

    clear errors[meal.id]
    pendingItems[meal.id] = nextQuantity       # marks this meal as needing sync

    if existing:
        existing.quantity = nextQuantity
    else:
        items.push({ mealId: meal.id, meal, quantity: 1, unitPrice: meal.price })
```

Stock validation happens **only against locally-known `meal.remainingOrders`** at click time — there is no server round-trip before the UI updates. This can go stale if stock changes elsewhere between page load and the click.

### 5.2 Debounced sync (client middleware)

```
on every CART action (add/setQuantity/remove/clear):
    run the reducer first                      # state already updated by the time this runs
    if action not cart-related, or mock mode: stop

    persist pendingItems to localStorage        # survives refresh mid-debounce

    cancel any previously scheduled flush
    if action == clearCart:
        flush()                                 # decisive action, sync immediately
    else:
        schedule flush() in 5000ms

function flush():
    mealIds = keys(pendingItems)
    if empty: return
    PATCH /cart/update { items: mealIds.map(id => {mealId: id, quantity: pendingItems[id]}) }
    on success:
        markSynced(mealIds)                     # delete these keys from pendingItems
        re-persist shrunk pendingItems to localStorage
    on failure:
        do nothing                              # entries stay pending, retried on next flush
```

### 5.3 Backend batch upsert (`updateCartItems`)

```
function updateCartItems(customerId, items):
    assertUserExists(customerId)
    orderableMeals = fetch meals where id in items.mealId, KEEP ONLY those that exist
                     # (stock/date checks here are currently disabled, see §6)
    cart, existingCartItems = getOrCreateCart(customerId) + its items

    for each item in items (IN PARALLEL, no shared lock):
        meal = orderableMeals.find(item.mealId)
        if meal not found: skip, log

        cartItem = existingCartItems.find(item.mealId)

        if cartItem missing and item.quantity <= 0:
            no-op                                # nothing to remove
        elif cartItem missing and item.quantity > 0:
            INSERT cart_items (cartId, mealId, cookId, quantity,
                                unitPrice = meal.price,            # snapshot
                                availableDate = meal.availableDate) # snapshot
        elif cartItem exists and item.quantity <= 0:
            DELETE cart_items WHERE id = cartItem.id
        elif cartItem exists and item.quantity > 0:
            UPDATE cart_items SET quantity = item.quantity WHERE id = cartItem.id

        catch any error per-item -> log only, DO NOT fail the request

    respond 200 { success: true }               # always, regardless of per-item outcomes
```

### 5.4 Hydration on load (client)

```
on mount:
    data = GET /cart   (skipped entirely in mock-data mode)

on data received, only once (hydratedRef guard):
    dispatch hydrateCart(data.items)

reducer hydrateCart(serverItems):
    if already hydrated: no-op                  # idempotent, only ever applies once per session
    items = serverItems.map(item =>
        pendingQuantity = pendingItems[item.mealId]
        pendingQuantity != undefined ? {...item, quantity: pendingQuantity} : item
    )
    hydrated = true
```

Local unsynced edits (restored from `localStorage` into `pendingItems` at store init) win over whatever the server returns — this prevents an interrupted sync from silently reverting a user's last action after a refresh.

### 5.5 Unload/backgrounding safety net

```
on "pagehide" OR (visibilitychange AND document.hidden):
    pending = pendingItems
    if empty: return
    cancel scheduled debounce timer
    fetch PATCH /cart/update { items } with keepalive: true, Authorization header
      # bypasses RTK Query entirely — no time for its middleware chain before the tab dies
    clearPendingCart()   # optimistic; response isn't awaited or checked
```

---

## 6. Known Gaps / Deliberate Simplifications

These are called out explicitly so they're a documented decision, not a silent bug:

1. **Stock/availability checks are disabled server-side.** `verifyMealIsOrderable` (`Backend/src/controllers/carts/util_cart.ts`) has the `remainingOrders <= 0` and `availableDate` checks commented out. The only enforcement today is client-side, against a possibly-stale `meal.remainingOrders` in Redux. A user could add more than available stock if two sessions race, or if the local meal snapshot is outdated.
2. **`PATCH /cart/update` never reports per-item failure.** All per-item errors (e.g. a unique-constraint race from concurrent duplicate adds) are caught and logged server-side, but the response is unconditionally `{ success: true }`. The client's `markSynced` will clear `pendingItems` for an item that may have silently failed to persist, since the mutation as a whole resolved successfully.
3. **Duplicate `mealId` in one request is a race**, not deterministic — items in a single `PATCH` batch are processed with `Promise.all` against one snapshot of existing cart items fetched up front, so two entries for the same meal in one request can both attempt an insert and rely on the DB unique constraint (`cart_id, meal_id`) to reject one, which is then swallowed by the per-item catch (see #2).
4. **`orderDeadline` is not checked** anywhere in the cart flow — only `availableDate` was ever intended to gate orderability (and that check is currently disabled per #1).
5. **Stock is not decremented at cart-add time.** `remainingOrders` is presumably decremented at order-placement time (outside this document's scope); the cart itself never reserves inventory, so stock can be oversold between "added to cart" and "checked out" even once #1 is re-enabled.
6. **`requireAuth` returns 422, not 401**, for missing/invalid auth — inconsistent with typical REST conventions, worth knowing if writing client-side error handling that branches on status code.

---

## 7. Error/UX Behavior Summary (client)

| Condition                                              | Client behavior                                                                                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Add when `meal.remainingOrders <= 0`                   | Sets `errors[mealId] = "This meal is out of stock"`, no state change, no sync                                                        |
| Add/set past `remainingOrders`                         | Sets `errors[mealId] = "Only N item(s) available"`, no state change, no sync                                                         |
| Quantity reaches 0 (via `removeItem` or `setQuantity`) | Item removed from `items`; `pendingItems[mealId] = 0` still queued for sync (server-side delete)                                     |
| Error displayed on a `MealCard`                        | Auto-dismissed via `dismissError` after 2s (`setTimeout` in a `useEffect`, cleaned up on unmount/re-trigger)                         |
| Sync request fails                                     | Silent — entry stays in `pendingItems`, retried on the next debounced flush (no user-facing error surfaced for a failed sync itself) |
