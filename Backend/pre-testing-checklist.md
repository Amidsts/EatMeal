# Pre-testing checklist

Everything that must be in place before the Backend can be tested end to end, with the delivery flow (`spec document/delivery.md`) as the newest path. Grouped by what blocks what: infrastructure → schema → seed data → test actors → running processes → known gaps to test around.

## 1. Infrastructure

- [ ] **Postgres** reachable via `DATABASE_URL`, with the **PostGIS extension** enabled (`CREATE EXTENSION IF NOT EXISTS postgis;`). `LocationEntity.getCooksByLocation` uses `ST_DistanceSphere`; nothing creates the extension for you (`location.md` §4).
- [ ] **Redis** reachable via `REDIS_URL` (default `redis://localhost:6379`). BullMQ queues and redlock both need it.
- [ ] `.env` has at least: `NODE_ENV` (the server exits without it; `DEVELOPMENT` enables dev mode), `PORT`, `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_TOKEN_SECRET`, `JWT_REFRESH_TOKEN_SECRET`, `PAYSTACK_SECRET_KEY` (test key), `PAYSTACK_PREFERRED_BANK`, Mailgun vars (OTP email), Cloudinary vars (meal images).
- [ ] **Paystack test mode** webhook URL pointing at `/v1/webhook/paystack` through a public tunnel (e.g. ngrok). Wallet funding only credits a wallet through the webhook, so without it no customer can ever pay for an order.

## 2. Schema

`src/migrations/` does not exist yet. Pick one of the two options below.

- [ ] **Option A, fresh dev DB with `SYNCHRONIZE_ORM=true`** (dev only). Start from an **empty** database. Synchronize turns a column type change (float → numeric) into drop-and-re-add, and adds NOT NULL columns that fail on existing rows.
- [ ] **Option B, generate the first migration:** `pnpm run migration:generate`, then **read the SQL by hand**, then run `pnpm run build && pnpm run migration:run`. Check that it contains:
  - [ ] `orders.sub_total`, `delivery_fee`, `service_fee`, `total` → `numeric(100,6)`
  - [ ] `order_items.unit_price`, `sub_total` → `numeric(100,6)`
  - [ ] `meals.price` → `numeric(100,6)`
  - [ ] Replace TypeORM's drop/add with `ALTER COLUMN ... TYPE numeric(100,6) USING <col>::numeric` if any rows exist.
  - [ ] New tables: `deliveries`, `delivery_offers`, `pending_balances`, `rider_availability`, `outbox`
  - [ ] `deliveries`: `UNIQUE(order_id)`, index `(assigned_rider_id, status)`
  - [ ] `delivery_offers`: index `(delivery_id, outcome)`, index `(rider_id, outcome)`, **partial unique** `uq_delivery_offers_one_pending (delivery_id) WHERE outcome = 'PENDING'`
  - [ ] `pending_balances`: `UNIQUE(wallet_id, reference_id, reason)`
  - [ ] `rider_availability`: `UNIQUE(rider_id)`, index `(online, active_delivery_id)`
  - [ ] `outbox`: partial index `idx_outbox_pending (status) WHERE status = 'PENDING'`
- [ ] The partial unique index on `delivery_offers` is what stops two live offers per delivery. Confirm it exists with `\d delivery_offers`.

## 3. Seed data

- [ ] **System wallets for NGN: `BASE_NGN`, `REVENUE_NGN`, `ESCROW_NGN`.** Nothing creates them today: `WalletEntity.getSystemWallet` is lookup-only and `getOrCreateSystemWallet` is never called. Without them:
  - wallet funding fails (BASE);
  - order payment fails (ESCROW);
  - delivery completion fails (REVENUE / ESCROW).

  Add a seed job or migration that inserts one row per type: `user_id = '<TYPE>_NGN'`, `type = '<TYPE>'`, `currency = 'NGN'`, `balance = 0`.
- [ ] `locations` populated. `populateLocation` runs on server start from `locations.csv`.
- [ ] `seedCooks` also runs on server start. It creates cooks and meals but **no cook wallets**, so seeded cooks cannot mark orders ready until they call `POST /v1/wallet`.

## 4. Test actors

Each needs a completed profile (`POST /v1/users/complete-profile`, which also sets their location) and a JWT carrying the right `role`.

- [ ] **Customer:** `POST /v1/wallet` (creates the wallet and a Paystack dedicated account), then fund the wallet through Paystack test mode, with the webhook reaching the server.
- [ ] **Cook:** `POST /v1/wallet` creates the `COOK_EARNING` wallet, which `POST /v1/cook/orders/:id/ready` requires. The cook also needs at least one meal with stock and a saved location (used as the pickup point).
- [ ] **Rider** (at least one, ideally two for race tests):
  - `POST /v1/wallet` creates the `RIDER_EARNINGS` wallet, which going online requires.
  - Then `POST /v1/rider/availability {online: true, latitude, longitude}` **within 10 km of the cook's saved location**.
- [ ] Riders must be separate users from the cook and the customer. Dispatch excludes both from their own orders.

## 5. Running processes

- [ ] API: `pnpm run dev`
- [ ] Worker: `pnpm run start:dev:worker`. **Required.** The worker runs:
  - dispatch;
  - offer expiry (25s);
  - the dispatch backoff (60s × 5 cycles);
  - the outbox relay (every 10s);
  - order expiry and Paystack webhook processing.

  Without it, "ready" never produces an offer.
- [ ] The worker process now opens its own Postgres connection (`workers/index.ts`). Before this change it never connected, so every DB-touching job would have failed.

## 6. Happy path to run first

1. Customer: `POST /v1/orders` → `POST /v1/orders/payment`. Expect:
   - order `PAID`;
   - `payments` `SETTLED`;
   - `deliveries` row `PENDING_DISPATCH`;
   - `pending_balances` `ESCROW_HOLD` `HELD`, with amount equal to `orders.total`.
2. Cook: `POST /v1/cook/orders/:id/preparing` → `PREPARING`.
3. Cook: `POST /v1/cook/orders/:id/ready` (returns the order). Expect:
   - order `AWAITING_PICKUP`, delivery `OFFERING`;
   - the outbox row turns `PUBLISHED`.
4. Rider: `GET /v1/rider/offers/current` (poll; push notifications are disabled) → `POST /v1/rider/offers/:offerId/accept` → delivery `ASSIGNED`, `orders.dispatcher_id` set.
5. Rider: `.../deliveries/:id/at-cook` → `.../picked-up`. Expect order `COMMUTING`.
6. Rider: `.../deliveries/:id/complete`. Expect:
   - delivery `COMPLETED`, order `DELIVERED`;
   - one `DISBURSEMENT` journal with 4 ledger legs summing to 0;
   - escrow −total, cook +subTotal, rider +deliveryFee, revenue +serviceFee;
   - `ESCROW_HOLD` `RELEASED`, and a `COOK_EARNING_PENDING` `HELD` row.
7. Verify for every touched wallet: `wallets.balance = SUM(ledger.amount)`.

## 7. Failure and race paths worth exercising

- [ ] Decline an offer: the next nearest rider gets one. Ignore an offer: it expires after 25s and moves on.
- [ ] No rider online: 5 backoff cycles 60s apart, then the delivery returns to `PENDING_DISPATCH` with a `critical:` log. There is no automatic recovery; that's M1 by design. To retry one by hand, set `status = 'OFFERING', dispatch_cycle = 0` together. Leaving `dispatch_cycle` at 5 makes the next sweep give up again immediately.
- [ ] Two riders accepting the same delivery. Only possible after an expiry/re-offer; only one can win.
- [ ] Double-tap `complete`: the second call is a no-op and money moves once.
- [ ] `fail` with a `note`:
  - delivery `FAILED`, order unchanged, escrow still `HELD`;
  - `critical:` log.
- [ ] Cook cancel at `PAID` and at `PREPARING` (delivery still `PENDING_DISPATCH`):
  - order and delivery `CANCELLED`, stock restored;
  - full `order.total` refunded: customer wallet `+total`, escrow `−total`, `ESCROW_HOLD` `HELD → REVERSED`, payment `SETTLED → REFUNDED`;
  - ledger legs sum to 0; `wallets.balance = SUM(ledger.amount)` for escrow and customer.
- [ ] Cook cancel after "ready" (delivery `OFFERING`/`ASSIGNED`/`AT_COOK`/`PICKED_UP`/etc.) is rejected `400 ORDER_ALREADY_IN_PROGRESS`; nothing changes.
- [ ] Re-cancel an already-`CANCELLED` order: `200`, order returned, no new ledger rows (idempotent).
- [ ] Cancel attempted by a cook who doesn't own the order: `404`.
- [ ] Cancel attempted by the customer: `403` (route is cook-only).
- [ ] Ready and cancel fired concurrently: exactly one succeeds; state consistent with the winner.

## 8. Behaviour changes testers must know

- **Money fields are now strings in every API response** (`"3500.000000"`, not `3500`): meal `price`, order totals and fees, cart `total`, wallet `balance`, payment/funding `amount`. There are no Web/Mobile clients yet, so nothing is broken, but test scripts must not compare these as numbers.
- **Cook cancel of a paid order now refunds the customer** (`refund.md`), but only while the delivery is still `PENDING_DISPATCH` — once "ready" has been called, cancel is rejected until M2 and escrow stays held. The "≥ 24h before delivery date" rule is not enforced yet because orders have no delivery date (`cook_availability.md` not built).
- **`FAILED` deliveries** leave the customer's money in escrow and the order in `COMMUTING`. There is currently **no API path out** (`delivery.md` §13.1), so resetting one needs direct DB work.
- **Meal `price` must be positive** and is rounded to 2 decimal places on input.

## 9. Known gaps (not blockers, but don't file them as new bugs)

- Push notifications are off: `workers/notification.ts` is commented out, and nothing pushes offers or completion events.
- No vanished-rider watchdog, no admin reassign, no geofence on `complete`. A rider marked `online` stays online until they toggle it off (`delivery.md` §5.5, §13, §14).
- The drop-off point is the customer's **profile** location, not the typed `delivery_address`.
- Existing issues outside the delivery work, surfaced while reading the code:
  - `payments` has no partial unique index on `order_id`, although `order_payment.md` §6 requires one.
  - `payOrder` throws a plain `Error` when its redlock is held, so the client sees a 500 instead of a friendly 400.
- There is no test suite. Everything above is manual, or scripted against a local DB.
