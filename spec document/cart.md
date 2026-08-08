# Cart System — Specification

Status: Draft, reverse-engineered from the current implementation (Backend + `web` frontend).
Author: Engineering
Scope: How a customer's cart is represented, mutated, persisted, and synced between the browser and the server.

---

## 1. Overview
The cart serves as a temporary workspace where users can modify quantities, remove items, or continue shopping without affecting inventory.

The cart is a **client-authoritative, server-persisted** system: the Redux store is the source of truth for what the user sees and interacts with, and the backend is treated as a slower, eventually-consistent mirror. Edits are applied to Redux instantly (optimistic), batched, and flushed to the server on a debounce timer rather than on every click. This trades strict consistency for a fast, non-blocking UI — a stock/quantity conflict is only discovered and surfaced after the fact, not blocked at click-time server-side.

One cart per user is enforced at the database level (`carts.user_id` has a unique index); a cart is lazily created on first access rather than at signup.

---

## 2. Architecture

### 2.1 High-Level Overview

```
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
  meal: MealType                 // full meal object, embedded — price/stock/availability read live from here
  quantity: number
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
  meal_id         uuid FK -> meals.id (ON DELETE CASCADE)   -- live reference
  cook_id         uuid, nullable                            -- SNAPSHOT of meal.cookId at add-time
  quantity        int                                       -- live, mutated by add/update/remove
  created_at
  updated_at
  UNIQUE (cart_id, meal_id)      -- DB-level guard against duplicate line items
  INDEX (meal_id), INDEX (cook_id)
```
---

## 4. Backend API

All routes are mounted at `/api/v1/cart` and require authentication (`validateJwtToken` + `requireAuth` — valid JWT **and** a complete user profile). `customerId` is derived from `req.userId`, never from the request body.

| Method  | Path                 | Body / Params                                                                | Success                                    | Notes                                                                 |
| ------- | -------------------- | ---------------------------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------- |
| `PATCH` | `/cart/update`       | `{ items: [{ mealId, quantity }] }`, `quantity` integer ≥ 0, non-empty array | `200 { success: true }`                    | Batched upsert/remove. `quantity: 0` means remove.                    |
| `GET`   | `/cart`              | —                                                                            | `200 { items: CartItem[], total: number }` | `total` computed live from `meal.price` (see §3).                     |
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
        items.push({ mealId: meal.id, meal, quantity: 1 })   # price read live from meal.price on display
```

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
            INSERT cart_items (cartId, mealId, cookId, quantity)  # no price/date snapshot — read live from meal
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