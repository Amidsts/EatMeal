# System Architecture Overview

| | |
| --- | --- |
| Status | Current state, verified against `Backend/src` on 2026-10-20 |
| PRDs | All — see `product-requirement-documents/00-index.md` |
| Related specs | Every feature spec in this directory; `payment.md` (money & ledger rules), `databaseModels.md` (schema) |

### 1. Summary

EatMeal's Backend is a single Express/TypeScript API process plus a separate BullMQ worker process, both sharing one Postgres (with PostGIS) database and one Redis. Money, orders and deliveries are made correct by Postgres transactions and conditional updates; Redis provides OTP storage, distributed locks (redlock) and job queues. External providers (Paystack, Google, Mailgun, Firebase, Cloudinary, Nominatim) are called only at the edges. The main accepted trade-off is a modular monolith: one deployable and one database, with clear module boundaries instead of services.

#### 1.2 Goals & Non-Goals

**Goals**
- One place that tells a new engineer which component owns what, which calls are sync vs async, and where trust boundaries are.
- Shared conventions every feature spec follows (layering, money type, error model, idempotency and locking patterns).

**Non-goals**
- Per-feature design (see each feature spec).
- Infrastructure/deployment topology (not yet defined in the repo).
- Splitting into microservices.

### 2. Background

- `requirements.md` asks for: double-entry ledger, webhook-driven payment confirmation, exactly-once webhook processing, atomic stock decrement, transactional settlement, outbox/durable jobs, geospatial discovery. Those are now implemented to varying degrees (see each spec's *Current state*).
- The previous version of this file was an early API brainstorm for password-based auth; that design was superseded (the system is password-free, see `auth.md`).
- `Web/` (React/Vite) and `Mobile/` (Expo) are early clients; only `web/` consumes the cart and auth APIs today.

### 3. Requirements & Constraints

**Functional:** defined per product in `product-requirement-documents/`.

**Non-functional (platform-wide targets)**

| Concern | Target |
| --- | --- |
| API latency | p95 < 300 ms for reads, < 800 ms for money-moving writes (excludes provider calls) |
| Webhook ack | p95 < 1 s (store + enqueue only) |
| Availability | 99.5% monthly for the API during beta |
| Money consistency | Strong: every balance change is in the same Postgres transaction as its ledger legs |
| Durability | Financial rows (ledger, journals, payments, wallet_funding, webhook_events) never deleted; daily backups, 30-day retention minimum |
| Scale (stage 1) | 1,000 users, < 10 req/s; design must not preclude 10M users (stage 2) |
| Privacy | NDPR: PII (email, phone, name, location) never in logs beyond ids/email; location precision limited in public responses |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  subgraph Clients
    WEB[web - React]
    MOB[mobile - Expo]
  end
  subgraph Backend
    API[API process - Express v1 routes]
    WRK[Worker process - BullMQ]
  end
  PG[(Postgres + PostGIS)]
  RD[(Redis: OTP, redlock, queues)]
  PS[Paystack]
  GG[Google Identity]
  MG[Mailgun]
  FB[Firebase FCM]
  CL[Cloudinary]
  NM[Nominatim / OSM]

  WEB & MOB -->|HTTPS, Bearer JWT + refresh cookie| API
  PS -->|webhook, HMAC-signed| API
  API --> PG
  API --> RD
  WRK --> PG
  WRK --> RD
  API --> PS & GG & MG & CL & NM
  WRK --> PS & FB
```

**Trust boundaries:** (1) client → API: authenticated by JWT access token + server-side session check; (2) Paystack → API: authenticated only by HMAC signature over the raw body; (3) API/worker → providers: outbound, provider responses are re-verified where money is involved.

| Component | Responsibility |
| --- | --- |
| `routes/v1/*` | HTTP surface: middleware chain, Joi validation (`validateInput`), call one controller, shape the response. No business logic. |
| `middlewares/` | `validateJwtToken` (identity + session liveness), `requireAuth` (identity + complete profile), `requireCompleteProfile` (stricter, 400 with message), `ensureUserIsACook` / `ensureUserIsARider` (role guards), `uploadFile`. |
| `controllers/*` | Business rules per domain: auth, otp, users, locations, meal, carts, orders, wallet, paystack, providers, delivery, reviews, featureFlag, deviceToken. |
| `models/*` | TypeORM entities with static `Partial<Entity>` helpers; atomic SQL helpers for money (`debitBalance`, `creditBalance`) and idempotent inserts (`insertData` = `INSERT … ON CONFLICT DO NOTHING`). |
| `workers/*` | `paystack.ts` (webhook processing), `orders.ts` (payment-deadline expiry sweep), `delivery.ts` (dispatch, offer expiry, outbox relay every 10 s, dispatch sweep every 30 s), `notification.ts` (disabled). |
| `jobs/one-off` | `populateLocation` (from `locations.csv`), `seedCooks` — run at server start. |
| `configs/*` | Provider clients, redis keys/Lua, redlock, app config, error catalogue. |

**Sync vs async**

| Sync (in request) | Async (worker) | Why |
| --- | --- | --- |
| Auth, cart, checkout, order payment (wallet → escrow), rider actions, completion settlement | Paystack webhook processing, payment-deadline expiry, dispatch offer loop, offer expiry, outbox relay, notifications | Internal money movement is fast and must give the user an immediate answer; anything driven by an external sender or a timer is retried by the queue and must not block the request. |

#### 5.2 Data model

See `databaseModels.md` for the full schema. Platform-wide conventions:

- uuid primary keys, snake_case columns, `created_at`/`updated_at` timestamptz.
- **Money:** `numeric(100, 6)` columns, typed `string` in TypeScript; arithmetic only via `utils/money.ts` (BigInt micro-units). No float ever touches money. Paystack amounts are kobo integers, converted with `koboToMoney`.
- **Ledger:** append-only; balance on `wallets` is a cache that must equal `SUM(ledger.amount)` per wallet (`payment.md`).
- **Ownership:** Postgres is the source of truth for everything except OTP codes (Redis, TTL) and queue state (Redis).
- **Migrations:** `src/migrations` does not exist. Schema is applied with `SYNCHRONIZE_ORM=true` on fresh dev DBs or a hand-reviewed generated migration (`pre-testing-checklist.md` §2). This must be resolved before any shared environment.

#### 5.3 Interfaces / API

- Base path `/v1`. Mounted routers: `/auth`, `/otp`, `/locations`, `/device-token`, `/users`, `/cart`, `/reviews`, `/meals`, `/orders`, `/webhook/paystack`, `/wallet`, `/feature-flags`, `/cook` (empty), `/rider`.
- **Auth:** `Authorization: Bearer <access JWT>`; refresh token only in httpOnly `refreshToken` cookie.
- **Errors:** `RouteError(message, status)` → JSON error with that status; anything else → masked 500. `HttpCode` has no 409 in most domains; race-loss errors are returned as 400 (cart uses 409 for a held lock).
- **Idempotency:** client `Idempotency-Key` header accepted on `POST /wallet/fund`; other writes are idempotent by state (conditional updates return the current resource on repeat).
- **Pagination:** `page`/`limit` or `count` query params, no cursors yet.
- **Versioning:** path-based (`/v1`); breaking changes require `/v2`.

#### 5.4 Key flows

The end-to-end money path, owned by four specs:

```mermaid
sequenceDiagram
  actor C as Customer
  participant API
  participant PS as Paystack
  participant W as Worker
  actor K as Cook
  actor R as Rider
  C->>PS: transfer / card / USSD
  PS->>API: webhook charge.success
  API->>W: enqueue
  W->>W: BASE → customer wallet (wallet_funding.md)
  C->>API: POST /orders (order.md)
  C->>API: POST /orders/payment
  API->>API: customer wallet → ESCROW, delivery row (order_payment.md)
  K->>API: ready
  API->>W: outbox → dispatch loop (delivery.md)
  R->>API: accept, at-cook, picked-up, complete
  API->>API: ESCROW → cook / rider / REVENUE (delivery.md §completion)
```

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Redis down | Connection errors in logs | No OTP, no locks (lock-guarded writes fail), no queues (webhooks stored but not processed, dispatch stalls) | Webhook rows durable in Postgres; sweeps re-enqueue on recovery (webhook sweep not yet wired — `webhook.md`) |
| Postgres down | Health check | Full outage | None beyond restart; no read replicas yet |
| Worker process down | Queue depth grows | Funding not credited, unpaid orders not expired, dispatch stalls | Run worker as a separate supervised process; alert on queue depth |
| Paystack slow/down | Initialize/verify errors | Card/USSD top-up fails; webhook verification retried by queue | Funding rows stay non-terminal; retries with backoff |
| Clock skew API vs DB | — | Offer TTL comparisons wrong | Offer timestamps use DB clock (`delivery.md`) |

### 6. Modules & test plan

Deep modules that are pure or near-pure and should have isolated unit tests (shared by several specs):

| Module | Interface | Tests |
| --- | --- | --- |
| `utils/money.ts` | `toMoney`, `addMoney`, `multiplyMoney`, `percentOfMoney`, `negateMoney`, `compareMoney`, `koboToMoney` | Exactness at scale 6, half-up rounding to 2 dp, negative values, large values, kobo conversion round-trip |
| `middlewares/validateJwtToken` | `(req, res, next)` | Missing token passes through; bad/expired JWT 401; inactive/expired/mismatched session 401 |
| `WalletEntity.debitBalance/creditBalance` | `(manager, walletId, amount) → boolean` | Conditional debit refuses overdraft and non-positive amounts (integration, real Postgres) |

### 7. Open questions

1. Migration strategy and tooling before the first shared environment.
2. Deployment topology (API and worker replicas, managed Postgres/Redis).
3. Centralised alerting for `critical:` logs.
