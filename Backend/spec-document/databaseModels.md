# Database Model

| | |
| --- | --- |
| Status | Generated from `Backend/src/models/**/*.entity.ts` on 2026-10-20 — the entities are the source of truth; update this file when they change |
| Related | `sysDesign.md` (conventions), `payment.md` (money invariants), each feature spec's §5.2 |

### 1. Summary

One Postgres database (PostGIS enabled) holds every domain table. All tables use uuid PKs, snake_case columns, `created_at`/`updated_at` timestamptz (except `outbox`/`webhook_events`, which only have `created_at`). Money is `numeric(100, 6)` read as `string`. This document lists every table, its key columns, constraints and the access pattern each index serves, and flags gaps between the designed and actual schema.

#### 1.2 Goals & Non-Goals

**Goals:** one accurate map of tables, relationships, constraints; indexes justified by access patterns; known schema gaps in one list.
**Non-goals:** column-by-column TypeORM options; migration SQL (none exist yet).

### 2. Background

The previous version of this file was an early brainstorm (password refresh tokens, `USER/SERVICE` wallet types, `disbursements` table, meal `delivery_fee`, cart `unit_price`). None of those match the current entities and have been removed. The brainstorm's ledger rules now live in `payment.md`.

### 3. Requirements & Constraints

- Money columns `numeric(100,6)`; never float (`meals.quantity_value` and `feature_flags.number_value` are float but are not money).
- Financial tables are append-only or terminal-state immutable: `ledger`, `journals`, `payments`, `wallet_funding`, `webhook_events`.
- Every idempotency guarantee in the specs maps to a unique index listed here.

### 5. Proposed Design

#### 5.1 Architecture overview — ERD

```mermaid
erDiagram
  users ||--|| auth : has
  users ||--o{ sessions : has
  sessions ||--|| refresh_tokens : "1:1"
  users ||--o| user_locations : has
  locations ||--o{ user_locations : "shared by"
  users ||--o{ device_tokens : has
  users ||--o{ meals : cooks
  users ||--o| carts : owns
  carts ||--o{ cart_items : contains
  meals ||--o{ cart_items : "in"
  users ||--o{ orders : "places (customer) / fulfils (cook)"
  orders ||--o{ order_items : contains
  orders ||--o{ payments : "paid by"
  orders ||--|| deliveries : "delivered by"
  deliveries ||--o{ delivery_offers : offers
  users ||--o| rider_availability : "rider state"
  users ||--o{ wallets : owns
  wallets ||--o{ ledger : legs
  journals ||--|{ ledger : groups
  wallets ||--o{ wallet_funding : "funded by"
  wallets ||--o{ pending_balances : earmarks
  users ||--o{ bank_accounts : has
  users ||--o{ reviews : writes
  users ||--o{ favourites : saves
```

#### 5.2 Data model

**Identity**

| Table | Key columns | Constraints / indexes | Notes |
| --- | --- | --- | --- |
| `users` | email, first_name, last_name, full_name, is_complete, role (`CUSTOMER\|COOK\|RIDER\|ADMIN`, default `'USER'`), bio, profile_image_url, phone_number, phone_number_country_code, country | — | **Gap:** no UNIQUE on `email` (signup does check-then-insert); default `'USER'` is not a `UserRole` value |
| `auth` | user_id, last_login_option (`GOOGLE\|APPLE\|EMAIL`) | — | **Gap:** no UNIQUE on `user_id` |
| `sessions` | user_id, is_active, refresh_token_id, expires_at | UNIQUE(refresh_token_id) | 1:1 with refresh token |
| `refresh_tokens` | current_token (sha256), previous_token, revoked | UNIQUE(current_token), UNIQUE(previous_token) | |
| `otp` | code, email, expire_at, is_used, type | INDEX(email) | **Unused** — OTPs live in Redis (`auth.md`); candidate for removal |
| `device_tokens` | user_id, platform, token, is_deleted | — | **Gap:** no UNIQUE(token) |

**Location**

| Table | Key columns | Constraints / indexes | Notes |
| --- | --- | --- | --- |
| `locations` | latitude, longitude (decimal), country, state, city, address | UNIQUE(latitude, longitude) | Shared cache of places. **Proposed:** GiST geography index (`location.md`) |
| `user_locations` | user_id, location_id | — | **Proposed:** UNIQUE(user_id) |

**Catalog & cart**

| Table | Key columns | Constraints / indexes | Notes |
| --- | --- | --- | --- |
| `meals` | cook_id, meal_name, description, category, price, currency, quantity_value, quantity_unit (`litre\|pieces\|packs`), image_url, max_orders, remaining_orders, pickup_address | — | **Proposed:** CHECK(remaining_orders >= 0), INDEX(cook_id) |
| `carts` | user_id | UNIQUE(user_id) | Lazily created |
| `cart_items` | cart_id, meal_id, cook_id (snapshot), quantity | UNIQUE(cart_id, meal_id), INDEX(meal_id), INDEX(cook_id) | FK cascades on cart/meal delete |
| `reviews` | user_id, cook_id, rating (default 0), comment | — | **Proposed:** INDEX(cook_id) for listing/aggregates |
| `favourites` | user_id, cook_id, is_deleted | — | **Proposed:** UNIQUE(user_id, cook_id) |

**Orders & delivery**

| Table | Key columns | Constraints / indexes | Notes |
| --- | --- | --- | --- |
| `orders` | customer_id, cook_id, status, delivery_option, delivery_fee, service_fee, delivery_address, sub_total, total, currency, dispatcher_id, delivered_at, deadline | — | **Proposed:** INDEX(status, deadline) for expiry sweep; INDEX(customer_id), INDEX(cook_id). Planned: cook_availability_id, delivery_date |
| `order_items` | order_id, meal_id, product_name, unit_price, quantity, sub_total | — | Snapshot at checkout |
| `deliveries` | order_id, cook_id, customer_id, assigned_rider_id, status, pickup/dropoff lat/lng, delivery_fee, dispatch_cycle, note, completed_at, failed_at | UNIQUE(order_id), INDEX(assigned_rider_id, status) | |
| `delivery_offers` | delivery_id, rider_id, cycle, offered_at, expires_at, outcome | INDEX(delivery_id, outcome), INDEX(rider_id, outcome), partial UNIQUE(delivery_id) WHERE outcome='PENDING' | One live offer per delivery |
| `rider_availability` | rider_id, online, last_ping_at, latitude, longitude, active_delivery_id | UNIQUE(rider_id), INDEX(online, active_delivery_id) | |
| `outbox` | event_type, payload, status, published_at | partial INDEX(status) WHERE status='PENDING' | |

**Money** (rules in `payment.md`)

| Table | Key columns | Constraints / indexes | Notes |
| --- | --- | --- | --- |
| `wallets` | user_id (varchar, synthetic for system), type, balance, currency | UNIQUE(user_id, type, currency) | |
| `journals` | event_type | — | **Gap:** no event_id |
| `ledger` | wallet_id, journal_id, amount, reference_id, reason | — | **Proposed:** INDEX(wallet_id), INDEX(journal_id), INDEX(reference_id) |
| `payments` | order_id, wallet_id, amount, currency, status, journal_id, error_message | — | **Proposed:** partial UNIQUE(order_id) WHERE status <> 'FAILED' (`order_payment.md`) |
| `wallet_funding` | wallet_id, user_id, provider, provider_reference, payment_method, amount, currency, status, journal_id, provider_metadata, error_message | UNIQUE(provider_reference) | |
| `pending_balances` | wallet_id, reference_id, reason, amount, status, released_at | UNIQUE(wallet_id, reference_id, reason) | |
| `bank_accounts` | user_id, account_number, account_name, bank_name, bank_code, customer_code, type, provider, provider_account_reference, currency, status, details | — | **Proposed:** INDEX(customer_code, provider) — webhook lookup |
| `webhook_events` | event_id, event_type, payload, processed_at | UNIQUE(event_id) | |

**Platform**

| Table | Key columns | Constraints / indexes |
| --- | --- | --- |
| `feature_flags` | key, key_type, boolean/array/string/number/date/json value | UNIQUE(key) |

#### 5.3 Interfaces / API

Not applicable — see feature specs.

#### 5.4 Key flows — transaction boundaries

| Transaction | Tables written atomically | Spec |
| --- | --- | --- |
| Checkout | meals (reserve), orders, order_items, cart_items (delete) | `order.md` |
| Order payment | wallets ×2, journals, ledger ×2, payments, orders, pending_balances, deliveries | `order_payment.md` |
| Funding settle | wallets ×2, ledger ×2, wallet_funding (journal should join) | `wallet_funding.md` |
| Cook ready | deliveries, orders, outbox | `delivery.md` |
| Accept offer | delivery_offers, rider_availability, deliveries, orders | `delivery.md` |
| Completion | journals, wallets ×4, ledger ×4, pending_balances ×2, deliveries, orders, rider_availability, outbox | `delivery.md` |
| Session issue | refresh_tokens, sessions | `auth.md` |

#### 5.5 Failure modes & edge cases

| Failure | Impact | Mitigation |
| --- | --- | --- |
| Duplicate users for one email (no unique index) | Two accounts, split wallets | Add UNIQUE(lower(email)) after dedupe |
| No migrations | Environments drift; synchronize can drop columns | Generate and review the first migration (`pre-testing-checklist.md` §2) |
| Missing indexes on hot paths (ledger, orders expiry) | Slow sweeps as data grows | Add proposed indexes in first migration |

### 6. Modules & test plan

- A schema test (integration) that boots a fresh DB from migrations and asserts every unique/partial index listed above exists — the idempotency guarantees in the specs depend on them.

### 7. Open questions

1. Drop the unused `otp` table?
2. `users.role` default `'USER'` — change to `CUSTOMER`?
3. Additive roles (brief) would need a `user_roles` table instead of `users.role` — decide before the first migration.
