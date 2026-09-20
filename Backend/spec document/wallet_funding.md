# Wallet Funding Lifecycle

## 1. Scope

Wallet funding is a customer moving money from an external source (bank transfer, card, USSD) into their EatMeal wallet as spendable platform credit. It is **inbound only** — there is no path from wallet funding back out to a bank; withdrawals/refunds are separate flows (rider withdrawal, order-cancellation refund-to-wallet) and are out of scope here.

**Only `WalletType.CUSTOMER` wallets can be funded.** A `RIDER_EARNINGS` (or any future non-customer) wallet only ever receives internal credits from settlement — it has no external funding path, no dedicated NUBAN for this purpose, and any funding attempt against one is rejected before touching money.

## 2. Entry points

Two distinct ways money reaches a wallet, both converging on the same webhook-driven credit step:

**a. Bank transfer to the dedicated NUBAN (passive, no app-initiated step)**
Every customer already has a `BankAccountEntity` row (`type: NUBAN`) provisioned at wallet creation (see `controllers/wallet`). A transfer to that account number can arrive at any time. Paystack fires `charge.success` on the existing webhook pipeline (`POST /v1/webhook/paystack/callback`) with `data.channel === "dedicated_nuban"`.

**b. Card / USSD (active, app-initiated)**
`POST /v1/wallet/fund {amount, paymentMethod}` — the customer picks an amount and pays inline. The backend must:
1. Resolve the caller's `CUSTOMER` wallet; 404 if none.
2. Generate an idempotency reference (`fund_<uuid>`), create a `wallet_funding` row (`status: PENDING`).
3. Call Paystack's transaction-initialize endpoint with that reference, `amount`, `email`, and a webhook-only channel restriction matching `paymentMethod`.
4. Return the provider's `authorization_url` (card) or USSD code to the client. **Nothing is credited here** — this step only starts the payment; the webhook is still the sole source of truth for success.

Both paths terminate in the same webhook handler and the same credit logic below — a card/USSD payment isn't "trusted" any more than a bank transfer just because the app initiated it.

## 3. Data model

**`wallet_funding`** — one row per funding attempt, matching this codebase's entity conventions (uuid PK, snake_case columns, `Partial<Entity>` static helpers).

```
- id: uuid
- wallet_id: uuid                 -- FK to wallets, always a CUSTOMER wallet
- provider: Provider               -- "paystack"
- provider_reference: string       -- UNIQUE. Ours for card/USSD (the idempotency key we generate),
                                    -- Paystack's transaction reference for a passive bank transfer.
- payment_method: CARD | BANK_TRANSFER | USSD
- amount: number                   -- kobo, matches Paystack's smallest-unit convention
- currency: Currency
- status: PENDING | PROCESSING | SETTLED | FAILED | REFUNDED
- journal_id: uuid | null          -- set once SUCCESS and the journal/ledger entries exist
- provider_metadata: jsonb | null  -- raw webhook payload, for audit
- error_message: string | null
- created_at / updated_at: timestamp
```

`provider_reference` carries a **unique index** — this is the primary idempotency guard (§6).

**`journals`** — one row per business event (a wallet funding is one journal).
```
- id: uuid
- source_type: WALLET_FUNDING              -- (also used by PAYMENT | REFUND | DISBURSEMENT elsewhere)
- source_id: uuid                   -- wallet_funding.id
```

**`ledger`** — immutable double-entry lines, insert-only, never updated or deleted. A wallet funding produces exactly two legs that sum to zero:
```
- id: uuid
- user_id: uuid
- journal_id: uuid
- amount: number                    -- signed: + for the wallet credit leg, - for the clearing debit leg
- reference_id: string              -- = wallet_funding.provider_reference, for tracing
- reason: string                    -- "wallet_funding"
```

**Internal ledger accounts are not accounts on Provider's side, They're an interpretation of where the money on the Provider's balance conceptually belongs.**

**Here's the mental model that makes it click: Paystack knows you have ₦X. Your ledger's job is to explain what that ₦X is owed to or earmarked for. escrow says "this slice is held for undelivered orders." platform_account says "this slice is our earned margin." payouts_in_transit says "this slice is on its way out the door." They partition the same pool of money into buckets of meaning. The buckets live in your books; the money lives in one Paystack balance.**

The **`BASE` wallet** is a system-owned balance/wallet (a `WalletType.BASE`)

## 4. Flow (bank transfer, the fully passive path)

```
Customer's bank
   │ transfer to dedicated NUBAN
   ▼
Paystack
   │ webhook: charge.success (channel = dedicated_nuban)
   ▼
POST /v1/webhook/paystack/callback         (existing handler, unchanged)
   │
   ├── 1. verify signature (existing — configs/paystack + verifyPaystackSignature)
   ├── 2. WebhookEventEntity.insertIfNotExists (existing — dedup on event_id = data.id)
   ├── 3. enqueue PaystackWebhookEvents job (existing)
   ▼ ack 200 immediately
   
[async, in workers/paystack.ts]
   │
   ├── 4. re-fetch the transaction from Paystack's Verify Transaction API
   │      using data.reference — do NOT trust the webhook payload's amount
   │      as ground truth (webhook.md: "don't trust event ordering" extends to
   │      "don't trust the payload" — verify against the provider's own API)
   ├── 5. resolve the funded wallet: BankAccountEntity.getBankAccount({ accountNumber: data.account_number })
   │      → walletId via that account's userId + WalletType.CUSTOMER
   ├── 6. idempotent credit (§6): insert wallet_funding (unique provider_reference),
   │      skip everything below if it already existed
   ├── 7. inside one DB transaction:
   │        - create journal (source_type: WALLET_FUNDING, source_id: wallet_funding.id)
   │        - insert 2 ledger legs (clearing debit, wallet credit)
   │        - UPDATE wallets SET balance = balance + :amount WHERE id = :walletId  (atomic, no read-modify-write)
   │        - update wallet_funding.status = SUCCESS, journal_id = journal.id
   ├── 8. mark WebhookEventEntity processed (existing)
   └── 9. notify customer (push/in-app) that their wallet was funded
```

Card/USSD funding (§2b) joins this same flow at step 1 — the only difference is `wallet_funding` already exists in `PENDING` before the webhook arrives, created by the initiate call, so step 6 updates that existing row by `provider_reference` instead of inserting a new one.

## 5. Authorization

- `POST /wallet/fund` requires the standard authenticated-session middleware, same as every other wallet route.
- The wallet resolved for funding must belong to the caller (`wallet.userId === req.userId`) **and** be `WalletType.CUSTOMER` — reject with 400 otherwise. This is what stops a rider/cook from external-funding their earnings wallet, which should only ever move via internal settlement.
- The webhook handler itself is provider-authenticated only (signature verification, §4 step 1) — there is no user session on that request; the funded wallet is resolved server-side from the dedicated account number the money landed in, never from anything the client claims.

## 6. Idempotency

Three layers, because "at least once" delivery means every one of these will eventually see a duplicate:

1. **Webhook delivery duplicates** — already handled by the existing `WebhookEventEntity` unique index on `event_id` + `INSERT ... ON CONFLICT DO NOTHING` (webhook.md's own prescribed pattern). A resent webhook never even reaches step 4.
2. **Funding-record duplicates** — `wallet_funding.provider_reference` carries a unique index. Step 6 does `INSERT ... ON CONFLICT (provider_reference) DO NOTHING` (or `insertIfNotExists`, matching `WebhookEventEntity`'s own helper). If the row already exists with `status: SUCCESS`, steps 7–9 are skipped entirely — this is the guard against the same transaction being credited twice even if two different webhook events (or a webhook retry racing a reconciliation sweep, §8) both reach step 6.
3. **Client-side duplicate initiate calls** (card/USSD only) — `POST /wallet/fund` should accept an optional client-supplied `Idempotency-Key` header; if a `wallet_funding` row already exists for that key in `PENDING`/`SUCCESS`, return the existing one instead of calling Paystack's initialize endpoint again. Prevents a double-tap or a client retry-on-timeout from opening two payment sessions for the same intent.

## 7. Concurrency control

- **Wallet balance updates never do read-modify-write in application code.** Step 7's `UPDATE wallets SET balance = balance + :amount` is a single atomic SQL statement — Postgres serializes concurrent updates to the same row via the row lock the `UPDATE` itself takes, so two simultaneous credits to the same wallet can't clobber each other the way a `SELECT balance` → `balance + amount` → `UPDATE` in application code could (same class of bug the earlier inventory-reservation work in this codebase already fixed with a conditional `UPDATE`).
- **Steps 7 (journal + ledger + balance) run inside a single DB transaction.** All three writes succeed or none do — there is never a state where a ledger leg exists without the corresponding balance update, or vice versa.
- **A `redlock` on the wallet is still worth taking** (`wallet:fund:<walletId>`, mirroring `configs/redlock`'s existing usage in `createWallet`) around the whole step-6-through-9 sequence — not because the balance update itself can race (it can't, per above), but because it prevents two concurrent webhook-processing jobs for the *same wallet* (e.g. a genuine transfer landing at the same moment a reconciliation sweep re-enqueues a stuck event for that same wallet) from doing redundant `wallet_funding` existence-checks and journal-creation attempts against each other. The lock is a throughput/contention optimization on top of the transactional guarantee, not a substitute for it.

## 8. Failure & reconciliation

- **`charge.failed` / expired transaction** — mark the matching `wallet_funding` row `FAILED` with `error_message`; no journal, no ledger entries, no balance change. Nothing to reverse since nothing was credited.
- **Dual-write gap** (event durably stored, enqueue lost) — already covered by the existing `sweepStuckPaystackWebhookEvents` pattern (webhook.md's Variant A reconciliation sweeper): re-enqueue anything `WebhookEventEntity` still shows unprocessed after N minutes.
- **Balance-integrity sweep (new)** — a periodic job comparing `wallets.balance` against `SUM(ledger.amount) WHERE wallet_id = :id` for every wallet touched in the last 24h. A mismatch means the cache and the source of truth diverged (a bug, a partial transaction that somehow committed inconsistently, manual DB intervention) — alert, don't auto-correct silently; a wallet balance is money, and silent auto-correction hides the bug that caused the drift.
- **Stuck `PENDING` funding rows** (card/USSD initiated but never confirmed or failed) — sweep anything `PENDING` older than the provider's own transaction-expiry window (typically ~30 min for Paystack) and mark it `FAILED` with `error_message: "expired"`, so it doesn't sit forever looking like a live payment attempt.

## 9. Status machine

```
PENDING ──success webhook──▶ SUCCESS   (wallet credited, terminal)
PENDING ──failed webhook───▶ FAILED    (terminal)
PENDING ──expiry sweep─────▶ FAILED    (terminal, error_message: "expired")
```

- No transition leaves `SUCCESS` or `FAILED` — a `wallet_funding` row is immutable once terminal, same principle as the ledger itself. A provider-side reversal of a *successful* transfer (e.g. a bank-initiated chargeback) is a distinct new event (a `REFUND`/`REVERSAL` journal debiting the wallet), not a mutation of the original `wallet_funding` row.

- ledger is WRITE and READ only, there is no DELETE and UPDATE

**Pre-requisite**
- Existing wallet for each of these types REVENUE | BASE | ESCROW