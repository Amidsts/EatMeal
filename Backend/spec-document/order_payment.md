# Order Payment (Wallet → Escrow)

## 1. Scope

Order payment is a customer paying for a `PENDING` order out of their own wallet balance. It is a **purely internal money movement** — wallet to escrow — with no provider API call and no webhook. Money already sitting in the customer's wallet (from wallet funding, refunds, etc.) simply gets re-labelled as "held for this order" via double-entry ledger legs; no cash crosses the Provider boundary at this step.

**Only customers pay, and only for their own order.** Settlement out of escrow to the cook/rider/platform-revenue wallets happens later, on delivery — out of scope here (see `disbursement.md`).

## 2. Entry point

`POST /v1/orders/payment {orderId}` — the customer initiates payment for one of their own `PENDING` orders. No payment method, no provider selection — the only source of funds is the wallet.

## 3. Data model

Follows this codebase's entity conventions (uuid PK, snake_case columns, `numeric(100, 6)` for every money column, `Partial<Entity>` static helpers on `BaseEntity`).

**`payments`** — one row per payment attempt against an order.

```
- id: uuid
- order_id: uuid                  -- FK to orders
- wallet_id: uuid                 -- FK to wallets, the customer's CUSTOMER wallet debited
- amount: numeric(100, 6)         -- = orders.total at the moment of payment
- currency: Currency
- status: PENDING | SETTLED | FAILED | REFUNDED
- journal_id: uuid | null         -- set once SETTLED and the journal/ledger entries exist
- error_message: string | null
- created_at / updated_at: timestamp
```

A **unique index on `order_id`** — an order can have at most one non-`FAILED` payment row at a time (§6). A prior `FAILED` attempt doesn't block a retry; retries create a new row, same as `wallet_funding`'s `provider_reference` uniqueness doesn't block a fresh reference after a failed attempt.

**`journals`** — reuses the existing table; a payment is one journal.

```
- id: uuid
- event_type: EventType.PAYMENT   -- already defined in models/journal/journal.types.ts
- event_id: uuid                  -- payments.id
```

**`ledger`** — reuses the existing table, insert-only. A payment produces exactly two legs that sum to zero:

```
- id: uuid
- wallet_id: uuid                 -- one leg per wallet touched
- journal_id: uuid
- amount: numeric(100, 6)         -- signed: - for the customer debit leg, + for the escrow credit leg
- reference_id: string            -- = payments.id, for tracing
- reason: string                  -- "order_payment"
```

No new `bank_account`/provider tables — this flow never talks to Provider. `BASE`/`platformAccount` is **not** a counterparty here (per `payment.md`'s own note): cash already crossed the Provider boundary when the wallet was funded. Paying for an order just moves value between two of _your own_ books — customer wallet → escrow — so `BASE` stays untouched.

**Wallet involved**: the customer's `WalletType.CUSTOMER` wallet (debit) and the system-owned `WalletType.ESCROW` wallet (credit), resolved via `WalletEntity.getSystemWallet(WalletType.ESCROW, currency)` (same helper `wallet_funding.md` uses for `BASE`).

## 4. Flow

```
Customer
   │ POST /v1/orders/payment {orderId}
   ▼
1. Load order, lock/validate:
     - order exists and belongs to the caller             → 404 otherwise
     - order.status === PENDING                            → 400 otherwise ("already paid / cancelled / expired")
     - order.deadline has not passed                        → 400 otherwise (let the expiry sweep own this order instead)
   │
   ▼
2. Idempotency guard (§6): a payments row already exists for this order_id?
     - status SETTLED  → return the existing payment, no-op (duplicate request/double-tap)
     - status PENDING  → return the existing payment, no-op (a prior request is/was in flight)
     - status FAILED   → proceed to create a fresh attempt (row #2 for this order)
     - none            → proceed
   │
   ▼
3. Resolve wallets:
     - customer wallet  = WalletEntity.getWallet({ userId, type: CUSTOMER })
     - escrow wallet     = WalletEntity.getSystemWallet(ESCROW, order.currency)
   │
   ▼
4. Balance check: customer wallet.balance <= 0 || wallet.balance >= order.total     → 400 "insufficient wallet balance" otherwise
   │  (an advisory check only — the real guard is the conditional UPDATE in step 6)
   ▼
5. Insert `payments` row (status: PENDING) — this is the idempotency anchor for step 2 on any retry
   │
   ▼
6. Inside one DB transaction, guarded by a redlock (§7) on `wallet:pay:<customerWalletId>`:
     a. Conditional debit: UPDATE wallets SET balance = balance - :amount
                            WHERE id = :customerWalletId AND balance >= :amount
        → if affected !== 1, roll back the whole transaction, mark payment FAILED,
          error_message "insufficient wallet balance" (the real, race-proof guard — see §7)
     b. create journal (event_type: PAYMENT, event_id: payment.id)
     c. insert 2 ledger legs: customer wallet (-amount), escrow wallet (+amount)
     d. UPDATE wallets SET balance = balance + :amount WHERE id = :escrowWalletId  (atomic, unconditional — escrow always accepts)
     e. update payments.status = SETTLED, journal_id = journal.id
     f. update orders.status = PAID  (conditional WHERE status = PENDING; affected !== 1 → roll back, 400)
     g. INSERT pending_balances ESCROW_HOLD (escrow wallet, reference = order.id, amount = payment.amount) ON CONFLICT DO NOTHING  — delivery.md §6.1a
     h. INSERT deliveries (status PENDING_DISPATCH, pickup/dropoff snapshot) ON CONFLICT (order_id) DO NOTHING  — delivery.md §6.1a
   │
   ▼
7. Notify customer + cook that payment succeeded (same TODO gap as wallet_funding.md §4 step 9 —
   no wallet-event notification path exists yet)
```

Step 6a is the whole flow's load-bearing line. Everything before it (step 4's balance check) is UX, not correctness — it only exists so a customer with an obviously insufficient balance gets a clean error immediately instead of discovering it after row creation. The transaction rolls back cleanly on 6a's failure since nothing else in the transaction has committed yet.

## 5. Authorization

- `POST /v1/orders/payment {orderId}` requires the standard authenticated-session middleware, same as every other order route.
- The order resolved must belong to the caller (`order.customerId === req.userId`) — reject with 404 (not 400 — don't leak the existence of other customers' orders) otherwise.
- No provider/webhook trust boundary exists in this flow at all — every input (`orderId`) comes from an authenticated session, and the amount is _never_ taken from the request body; it is always read server-side from `order.total`. This is the one flow in the whole payments surface where the client cannot influence the amount moved, precisely because there's no external gateway to hand an amount to in the first place.

## 6. Idempotency

Two layers — fewer than `wallet_funding.md`'s three, because there's no provider webhook here to deliver "at least once":

1. **Funding-record duplicates never apply** — irrelevant here, no provider involved.
2. **`payments.order_id` uniqueness among non-`FAILED` rows** — the primary guard (§4 step 2). A double-tap on "Pay now", a client retry-on-timeout, or a second browser tab all resolve to "return the existing `PENDING`/`SETTLED` row" rather than debiting the wallet twice. Enforced with a **partial unique index** (`UNIQUE (order_id) WHERE status != 'FAILED'`). A plain unique index on `order_id` alone would incorrectly block a legitimate retry after a `FAILED` attempt.
3. **Concurrent identical requests racing step 5** — two simultaneous `POST /pay` calls for the same order can both pass step 2's guard before either has inserted a row (the check-then-insert gap). The partial unique index above is what actually closes this: `insertData`-style `INSERT ... ON CONFLICT DO NOTHING` on `payments`, same helper convention as `WalletFundingEntity`/`WebhookEventEntity`, means only one insert wins; the loser re-reads the row that was actually inserted and treats it as the §4-step-2 "already exists" case rather than proceeding to debit.

## 7. Concurrency control

- **The wallet debit never does read-modify-write.** Step 6a is a single conditional `UPDATE ... WHERE balance >= :amount`, not a `SELECT balance` → compare in application code → `UPDATE`. This is the same fix already applied to inventory reservation (`reserveInventory`'s conditional `UPDATE ... WHERE remaining_orders >= :quantity`) and to wallet-funding credits — same bug class, same fix, third occurrence in this codebase. Two concurrent payment attempts against a wallet with just enough balance for one of them can't both succeed; Postgres serializes via the row lock the `UPDATE` itself takes, and exactly one gets `affected === 1`.
- **The escrow credit (step 6d) does not need a conditional guard** — escrow always accepts more, there's no insufficiency case on the credit side. Same asymmetry `wallet_funding.md` accepts for `BASE`'s debit leg (unconditional, since `BASE` is allowed to go negative as a clearing account).
- **Steps 6a–6f run inside one DB transaction.** The debit, the journal, both ledger legs, the escrow credit, and both status flips (`payments.status`, `orders.status`) either all commit or none do — there is never a state where a customer's wallet was debited but no escrow credit or journal exists, or where `orders.status` flips to `PAID` without a corresponding ledger entry.
- **A `redlock` on the customer's wallet** (`wallet:pay:<customerWalletId>`), taken for the duration of steps 5–6, same role as `wallet_funding.md §7`'s `wallet:fund:<walletId>` lock: not a substitute for the conditional `UPDATE`'s correctness guarantee (that holds with or without the lock), but a contention/throughput optimization — it stops two concurrent payment attempts for the _same customer_ (a double-tap racing a legitimate retry) from both doing redundant idempotency-check reads and journal-creation work against each other before the DB-level guards resolve which one actually wins.
- **No lock is needed on the order or the escrow wallet.** The order's own state machine (§9) plus the `payments.order_id` uniqueness (§6) already prevent two payments from applying to one order; escrow's credit is unconditional and commutative, so concurrent credits from _different_ orders' payments never conflict with each other.

## 8. Failure & reconciliation

- **Insufficient balance at debit time (step 6a)** — mark the `payments` row `FAILED`, `error_message: "insufficient wallet balance"`; no journal, no ledger entries, no status change on the order (`orders.status` stays `PENDING`, so the customer can retry once they've funded their wallet, until the order's own deadline sweep catches it — see `order.md §... releaseExpiredOrderInventory`).
- **Order already past its payment deadline** — rejected before any wallet touch (§4 step 1); the order's own expiry sweep (`releaseExpiredOrderInventory`, already implemented in `controllers/orders`) owns releasing that inventory, this flow doesn't duplicate that responsibility.
- **Balance-integrity sweep** — reuses the same sweep `wallet_funding.md §8` already specs (`wallets.balance` vs `SUM(ledger.amount)`), since this flow writes to the same `wallets`/`ledger` tables. No separate sweep needed for order payment specifically.

## 9. Status machine

**`payments`**

```
PENDING ──debit + credit succeed──▶ SETTLED   (escrow credited, terminal)
PENDING ──insufficient balance───▶ FAILED     (terminal, retryable via a new row)
PENDING ──stuck-payment sweep────▶ FAILED     (terminal, error_message: "expired")
```

**`orders`** (the slice this flow owns)

```
PENDING ──payment SETTLED────────▶ PAID
```

No other order transition is triggered from this flow — `PAID → PROCESSING → ... → DELIVERED` and `PENDING → CANCELLED`/`EXPIRED` are owned elsewhere (`order.md`).

- No transition leaves `SETTLED` — a `payments` row is immutable once terminal, same principle as `wallet_funding.md §9` and the ledger itself. A refund on order cancellation is a distinct new event (a `REFUND` journal crediting the customer wallet and debiting escrow), never a mutation of the original `payments` row.
- Ledger stays write-and-read-only — no `UPDATE`/`DELETE`, consistent with every other flow touching this table.

## Pre-requisites

- The `ESCROW` system wallet must exist for each currency before this flow can run — same bootstrap requirement `wallet_funding.md` already states for `BASE`, via `WalletEntity.getSystemWallet` (note: as currently implemented this is a plain lookup, not a get-or-create — the system wallet must be seeded ahead of time or this call needs restoring its `orIgnore`-insert fallback before go-live).
- `orders.total`, `orders.currency` must already be finalized by the time this flow runs (they are — set at order creation, per `order.md §3`).
