## Project

EatMeal is a food pre-ordering platform connecting customers with home cooks, covering meal browsing, cart/checkout, wallet-based payments (Paystack), and order fulfillment.

This is a monorepo with one top-level directory per surface:

- **`Backend/`** — the API. Built out.
- **`Web/`** — the web client. Not started yet.
- **`Mobile/`** — the mobile client. Not started yet.

See `CLAUDE.md` for repo-wide guidance when working with AI; the `code-implementation` skill in `.claude/skills/` defines the spec-first / small-steps / adversarial-review process used on this codebase.

---

## Backend

### Stack

- **Express** — HTTP API
- **TypeORM + Postgres** — data layer
- **Redis** (ioredis) + **redlock** — caching and distributed locks
- **BullMQ** — background jobs / workers
- **Paystack** — payment provider (wallet funding, order payment)
- **Firebase Admin** — push notifications / auth
- **Cloudinary** — media storage

### Getting started

```bash
cd Backend
pnpm install
cp .env.example .env   # fill in credentials
pnpm run dev
```

### Scripts

Run from `Backend/`:

| Script | Description |
| --- | --- |
| `pnpm run dev` | Start the API in watch mode |
| `pnpm run build` | Compile TypeScript and rewrite path aliases |
| `pnpm run start:dev` | Build then run the compiled API |
| `pnpm run start` | Run the compiled API (production) |
| `pnpm run start:dev:worker` | Start the background worker in watch mode |
| `pnpm run start:worker` | Run the compiled background worker |
| `pnpm run migration:generate` | Generate a TypeORM migration from entity changes |
| `pnpm run migration:run` | Run pending migrations against the database |

There is no test suite and no configured lint script in this codebase yet.

### Architecture

- Entry point: `src/index.ts` — connects to Postgres, runs one-off startup jobs, then starts the HTTP server.
- Path aliases are rooted at `src/` (via `tsconfig.json` `baseUrl`), so internal imports are written relative to `src/` (e.g. `models/wallet/wallet.entity`) rather than with `../../`. `tsc-alias` rewrites these on build.
- `src/models/<domain>/` — one directory per data domain (entities, repositories, types). Domains include `auth`, `orders`, `payment`, `wallet`, `ledger`, `journal`, `meal`, `cart`, `reviews`, `location`, and others — see `src/models/` for the full list.
- `src/controllers/` and `src/routes/v1/` — one directory per API resource, mirroring the model domains.
- `src/jobs/` and `src/workers/` — background job definitions and the BullMQ worker process.
- `src/middlewares/`, `src/configs/`, `src/utils/` — cross-cutting request handling, app/environment configuration, and shared utilities.

---

## Web

Not started yet.

## Mobile

Not started yet.
