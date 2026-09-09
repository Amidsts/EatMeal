# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

See `AI_WORKFLOW.md` in this directory for how to work with AI on this codebase — spec-first for new flows, small verifiable steps, and a mandatory separate adversarial review pass (with human sign-off) for anything touching money movement (`orders`/`paystack`/`wallet`/`ledger`/`journal`/`payment`).

## Commands

Run from the `Backend/` directory (pnpm is the package manager — `pnpm-lock.yaml` is present).

```bash
pnpm run dev              # start the API with hot-reload (ts-node-dev), reads .env
pnpm run build            # tsc + tsc-alias -> build/ (resolves the "models/...", "utils/..." style imports)
pnpm run start            # run the compiled build/index.js
pnpm run start:dev:worker # start the BullMQ worker process with hot-reload
pnpm run start:worker     # run the compiled build/workers/index.js

pnpm run migration:generate  # generate a TypeORM migration from current entity state
pnpm run migration:run       # run migrations against build/models/datasource.js
```

There is no test suite and no configured lint script in this codebase (eslint is a devDependency but there is no `eslint.config.js` or `lint` script) — don't assume either exists.

Local dev expects Postgres and Redis running (`DATABASE_URL`, `redisUrl` in `.env`). `SYNCHRONIZE_ORM=true` in `.env` makes TypeORM auto-sync entity schema to the dev DB on boot (`models/datasource.ts` — `synchronize: isDev && !!synchronizeOrm`, dev-only, never in production). There is no `migrations/` directory yet — schema changes currently ship via `synchronize`, not migrations.

## Architecture

Express + TypeORM (Postgres) + Redis (ioredis + `redlock` for distributed locks) + BullMQ for background jobs. Path aliases are **not** declared via `tsconfig.json` `paths` — instead `baseUrl` is `./src`, so every internal import is written relative to `src/` (e.g. `models/wallet/wallet.entity`, `configs/errors`, `utils/logger`) rather than with `../../`. `tsc-alias` rewrites these on build.

### Request flow

`src/index.ts` boots the DB connection, runs one-off seed jobs, then starts `configs/app.ts` (the Express app). `configs/app.ts` wires global middleware (cors, cookies, helmet, JSON body parsing — **except** `/v1/webhook/*`, which skips the JSON parser because webhook signature verification needs the raw body), mounts `routes/v1` at `/v1`, and ends with a global error handler + 404 catch-all.

Per-domain routers live in `routes/v1/<domain>/index.ts` and follow the same shape throughout:
```
router.use(validateJwtToken, requireAuth[, requireCompleteProfile]);
router.<verb>("/path", validateInput(schema[, "params"|"query"]), asyncWrapper(async (req: IRequest, res) => { ... }));
```
- `validateJwtToken` decodes the JWT into `req.userId` / `req.role` if present (does not itself reject a missing token).
- `requireAuth` rejects if there's no `userId`, then loads the `UserEntity` and rejects if the profile isn't complete-enough to exist.
- `requireCompleteProfile` is a stricter follow-on gate used by routes that need a fully onboarded user (e.g. `wallet`).
- `validateInput(schema, "body"|"params"|"query")` runs a Joi schema (schemas live in each route folder's `validations.<domain>.ts`) and assigns the parsed value back onto `req[fieldType]`.
- `asyncWrapper` catches rejected promises from the handler and forwards them to Express's error middleware — **handlers never need their own try/catch for control flow**, they just `throw new RouteError(message, httpCode)`.
- Route handlers call into `controllers/<domain>/index.ts` and respond with `res.json(result)` / `res.status(n).json(result)` directly (the `handleResponse` helper in `utils/response.ts` is only used by the global error handler, not by route handlers).

Controllers are the only layer allowed to throw `RouteError` (client-facing, from `configs/errors`) — it carries an HTTP status code and its message is shown to the user as-is. `InternalError` is for errors that should never reach the client. The global handler in `configs/app.ts` maps `RouteError` → its own status/message, JWT errors → 401, and anything unrecognized → a generic 500.

### Data layer conventions (`models/<domain>/`)

Each domain has `<name>.entity.ts` (+ `<name>.types.ts` for enums/status machines it owns). Conventions to follow when adding a new entity, established across `orders`, `wallet`, `payment`, `walletFunding`, `journal`, `ledger`:
- `uuid` primary key via `@PrimaryGeneratedColumn("uuid")`.
- snake_case DB columns via `@Column({ name: "snake_case", ... })`, camelCase TS fields.
- money columns are `numeric(100, 6)` (`type: "numeric", precision: 100, scale: 6`) — **not** `float`/`number` column types, to avoid floating-point drift on ledger-critical amounts.
- entities extend TypeORM's `BaseEntity` and expose their own static helpers instead of controllers reaching for `getRepository()` directly from outside the model file — typical shape: `create<X>`, `get<X>(criteria: FindOptionsWhere<X>)`, `update<X>(criteria, data)`, sometimes `insertIfNotExists` (an `INSERT ... ON CONFLICT DO NOTHING` keyed off a unique index, used for idempotency anchors) or a conditional `UPDATE ... WHERE <balance/stock> >= :amount` (see `WalletEntity.debitBalanceIfSufficient`, `reserveInventory` in `controllers/orders/util_order.ts`) — **never** a read-then-compare-then-write for anything money- or stock-related; concurrent requests must be resolved by the DB's row lock on a single conditional `UPDATE`, not application-level checks.
- multi-step writes that must be all-or-nothing go through `AppDataSource.transaction(async (manager) => { ... })`, and every write inside must use `manager.getRepository(X)` / pass `manager` into the entity's static helpers rather than the entity's own default repository.

### Money movement model (orders payment / wallet funding)

Wallets (`models/wallet`), journals (`models/journal`) and ledger entries (`models/ledger`) implement double-entry bookkeeping: a `journal` row represents one business event; a pair of signed `ledger` rows (negative debit leg, positive credit leg, summing to zero) records the actual movement between two wallets; `wallets.balance` is a denormalized cache of `SUM(ledger.amount)` per wallet (see `LedgerEntity.getWalletBalance`, used by periodic reconciliation). System-owned wallets (`BASE`, `REVENUE`, `ESCROW` — see `models/wallet/wallet.types.ts`) are looked up per-currency via `WalletEntity.getSystemWallet`/`getOrCreateSystemWallet` using a synthetic `userId` like `ESCROW_NGN`.

Both money-moving flows (`controllers/orders/index.ts` `payOrder`/`settlePayment`, `controllers/paystack/funding.ts` `creditWalletFunding`) follow the same shape: acquire a `redlock` keyed on the wallet (`configs/redlock`, e.g. `wallet:pay:<walletId>` / `wallet:fund:<walletId>`) to serialize concurrent attempts against the same wallet, create the journal, do the conditional debit/credit + ledger inserts inside a DB transaction, then flip status fields. Amounts are always read server-side (`order.total`, the verified Paystack transaction amount) — **never** taken from the request body, since this is the boundary where client-supplied values would be a direct money-manipulation vector.

### Background jobs

`workers/index.ts` is a separate process entry point (`start:worker` / `start:dev:worker`) that imports each worker module for its side effects (registering a BullMQ `Worker` + scheduling its repeatable job). Queue definitions live in `workers/queues/*Queue.ts` (queue instance + a `schedule<X>` function using `repeat: { every: ... }`); the worker files in `workers/*.ts` consume them and call back into the relevant controller (e.g. `orders.ts` worker calls `releaseExpiredOrderInventory` from `controllers/orders`). Don't put business logic in the worker file itself — it should just dispatch to a controller function, same as a route handler does.

### Error messages

Client-facing error strings are centralized in `utils/errors.ts` as a single exported `errors` object (one object for the whole codebase, not per-domain files) — static messages as string values, messages needing interpolation as functions (e.g. `errors.NOT_A_COOK(name)`, `errors.WALLET_NOT_FOUND(walletId)`). Add new domains' messages as new keys on the same object rather than creating new files, and reference them as `errors.KEY` at call sites (no destructuring at the top of a controller file — that was tried and reverted in favor of explicit `errors.X` usage everywhere).

### Logging

`utils/logger.ts`'s `createLogger(ModuleType, "FEATURE_NAME")` is called once per file as `const logger = createLogger(ModuleType.Controller, "ORDERS")` (see the `ModuleType` enum for the available layers: Controller, Service, Model, Repository, Route, Util, Job, Config, Entry, Middleware). Log lines are `logger.info/error/warn/debug(message, dataObject)` — always pass structured context as the second argument rather than interpolating into the message string.
