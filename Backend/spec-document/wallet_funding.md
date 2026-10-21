# Wallet Creation & Funding

| | |
| --- | --- |
| Status | Built with critical defects (§2) — **no funding can currently settle** |
| PRD | `product-requirement-documents/06-wallet-and-funding.md` (WAL-FR-1…15, 19) |
| Code | `controllers/wallet` (`createWallet`, `getWallet`, `initiateWalletFunding`), `controllers/wallet/bankAccountProvider.ts`, `controllers/paystack/{client,funding,index}.ts`, `controllers/providers`, `routes/v1/wallet`, `models/{wallet,walletFunding,bankAccount}` |
| Rules | `payment.md` (ledger, BASE semantics); `webhook.md` (ingestion) |

### 1. Summary

Each user gets one wallet typed by role, and customers get a Paystack dedicated virtual account (NUBAN) at wallet creation. Money reaches a customer wallet two ways — a passive bank transfer to the NUBAN, or an app-initiated card/USSD charge — and both are credited **only** by the `charge.success` webhook after re-verifying the transaction with Paystack's API. Crediting is one `WALLET_FUNDING` journal: `BASE −amount`, `customer +amount`, in one transaction with the funding row's status flip. Trade-off accepted: the user waits for the webhook (seconds) instead of trusting the client redirect, in exchange for never crediting unpaid money.

#### 1.2 Goals & Non-Goals

**Goals**
- Every successful provider charge credits exactly one customer wallet exactly once.
- Amounts come from Paystack's verify API, never the webhook payload or the client.
- Unmatched deposits are held for manual review, never lost or credited to the wrong wallet.
- Only `CUSTOMER` wallets can be externally funded.

**Non-goals**
- Withdrawals, payouts (`disbursement.md`), refunds (`refund.md`).
- Multiple providers live at once (`ACTIVE_PROVIDER` flag picks one; only Paystack implemented).
- Chargeback handling (open question in `payment.md`).

### 2. Background

**What exists today**
- `POST /v1/wallet` → `createWallet`: redlock `wallet:create:<userId>` (400 if held) → existing wallet returned → else create Paystack customer + dedicated account → `bank_accounts` row (`NUBAN`) → `wallets` row (`WalletType[user.role]`, currency from country).
- `GET /v1/wallet/retrieve` → caller's wallet.
- `POST /v1/wallet/fund {amount: int naira > 0, paymentMethod: CARD|USSD}` + optional `Idempotency-Key` header → `initiateWalletFunding`: customer only; `createWallet` (idempotent); reference = key or `fund_<uuid>`; existing row for that reference → return it (PENDING/SETTLED) or 400 (failed); insert `wallet_funding` (PENDING) → Paystack initialize (amount × 100 kobo, single channel) → row updated to `PROCESSING` with `provider_reference` and metadata → return `{reference, authorizationUrl}`.
- Webhook path in `webhook.md`; worker → `processChargeEvent` → `charge.success` / `charge.failed`.

**Current state vs design (verified 2026-10-20)**

| # | Issue | Evidence | Severity |
| --- | --- | --- | --- |
| F1 | **BASE leg throws.** Settlement calls `creditBalance(base, negateMoney(amount))`; `creditBalance` rejects non-positive amounts → the transaction always rolls back → **no funding ever credits**. | `settleWalletFunding` | Critical |
| F2 | **Card/USSD rows have no journal.** `initiateWalletFunding` inserts without `journal_id`; settlement writes legs with `journalId: walletFunding.journalId!` (null) → NOT NULL violation. | `initiateWalletFunding`, `settleWalletFunding` | Critical |
| F3 | Webhook processing reads `payload.type`, but Paystack sends `event`; `.split` on undefined throws → every job fails. | `processWebhookEvent` (see `webhook.md` W1) | Critical (verify with a real event) |
| F4 | `resolveWallet` returns an un-awaited promise for card/USSD references → `wallet.id` undefined → lock key `wallet:fund:undefined`. | `resolveWallet` | High |
| F5 | Unmatched `customer_code` → logs and returns; no `AWAITING_APPROVAL` row is created (enum exists, never used). Money received but invisible. | `resolveWallet` | High |
| F6 | Journal created outside the transaction for passive transfers (orphans on failure). | `resolveWallet` | Medium |
| F7 | Initialize failure leaves the row `PENDING` with `error_message` but no status change; no stuck-row sweep. | `initiateWalletFunding` | Medium |
| F8 | Lock held → plain `Error`; with no queue retries configured (W3) the event is never reprocessed. | `handleChargeSuccess` | High |
| F9 | `charge.failed` only fails rows still `PENDING`; card/USSD rows are `PROCESSING`, so failures are never recorded. | `failWalletFunding` | Medium |
| F10 | Customer not notified on credit. | TODO in code | Medium |

### 3. Requirements & Constraints

**Functional:** WAL-FR-1…15, 19.

**Non-functional**

| Concern | Target |
| --- | --- |
| Credit latency | p95 < 30 s from Paystack success to wallet credit |
| Exactly-once | 0 double credits: webhook dedup + unique `provider_reference` + conditional status flip |
| Initialize latency | p95 < 2 s (Paystack bound), 10 s timeout |
| Stuck rows | Non-terminal funding older than 30 min swept to `FAILED` "expired" (after a final verify call) |
| Amounts | Integer naira input; kobo at provider boundary; numeric(100,6) internally |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  C[Customer] -->|POST /wallet| W[wallet controller] --> PS[Paystack customer + dedicated account]
  C -->|POST /wallet/fund| W -->|initialize| PS
  C -->|pays: card/USSD page or bank transfer to NUBAN| PS
  PS -->|charge.success / charge.failed| WH[webhook route - webhook.md]
  WH --> Q[PaystackWebhookEvents queue]
  Q --> F[funding processor]
  F -->|verify transaction| PS
  F --> DB[(wallet_funding, wallets, journals, ledger)]
```

| Component | Responsibility |
| --- | --- |
| `createWallet` | Idempotent per user; provisions NUBAN for customers (proposed: earning wallets don't need a NUBAN — see §7) |
| `initiateWalletFunding` | Idempotent intent creation + Paystack initialize |
| Funding processor (`controllers/paystack/funding.ts`) | Verify, resolve wallet, settle or hold, fail |
| Provider registry (`controllers/providers`) | `ACTIVE_PROVIDER` → handler interface (`initializeTransaction`, `verifyTransaction`, `createBankAccount`) |

#### 5.2 Data model

```
wallet_funding
  id, wallet_id, user_id, provider, provider_reference UNIQUE (ours for card/USSD, Paystack's for transfers),
  payment_method CARD | BANK_TRANSFER | USSD, amount numeric(100,6), currency,
  status PENDING | PROCESSING | SETTLED | FAILED | CANCELLED | AWAITING_APPROVAL,
  journal_id NULL until SETTLED (created inside the settle transaction), provider_metadata jsonb, error_message

bank_accounts   type NUBAN; customer_code used to match passive transfers
                PROPOSED: INDEX (customer_code, provider)
```

Ledger per funding (journal `WALLET_FUNDING`, reason `wallet_funding`, `reference_id = provider_reference`):
```
BASE      −amount   (allowNegative)
customer  +amount
```

**Status machine**
```
PENDING ──initialize ok──▶ PROCESSING
PENDING | PROCESSING ──verified success──▶ SETTLED (terminal)
PENDING | PROCESSING ──charge.failed / verify says failed──▶ FAILED (terminal)
PENDING | PROCESSING ──stuck > 30 min, verify not success──▶ FAILED "expired"
(new row) ──transfer from unknown customer_code──▶ AWAITING_APPROVAL ──ops approves──▶ SETTLED
```
No transition leaves `SETTLED`/`FAILED`; a later reversal is a new journal.

#### 5.3 Interfaces / API

Router chain: `validateJwtToken, requireAuth, requireCompleteProfile`.

| Method + path | Request | Success | Errors |
| --- | --- | --- | --- |
| `POST /v1/wallet` | — | 200/201 wallet (+ NUBAN details for customers) | 400 profile incomplete; 409 creation in progress (proposed; 400 today); 502 provider error |
| `GET /v1/wallet/retrieve` | — | 200 `{wallet, bankAccount}` (proposed include account) | 404 no wallet |
| `POST /v1/wallet/fund` | `{amount: int ≥ 100 (proposed min), paymentMethod: CARD\|USSD}`; header `Idempotency-Key` (optional) | 201 `{reference, authorizationUrl \| ussdCode}` | 400 not a customer / bank transfer / failed key; 502 provider |
| `GET /v1/wallet/funding/:reference` (proposed) | — | 200 `{status, amount}` for client polling after redirect | 404 |

#### 5.4 Key flows

**Settle (proposed final form, fixes F1–F6, F8)**

```mermaid
sequenceDiagram
  participant Q as Worker job
  participant F as funding processor
  participant PS as Paystack
  participant DB as Postgres
  Q->>F: charge.success {reference}
  F->>PS: GET /transaction/verify/:reference
  PS-->>F: status, amount (kobo), channel, customer_code
  alt status != success
    F->>DB: fail row if non-terminal; done
  end
  F->>DB: find wallet_funding by reference
  alt not found (passive transfer)
    F->>DB: bank_accounts by (customer_code, provider)
    alt no match
      F->>DB: INSERT wallet_funding AWAITING_APPROVAL (wallet_id NULL); critical log; done
    end
    F->>DB: INSERT wallet_funding PENDING ON CONFLICT (provider_reference) DO NOTHING; re-select
  end
  F->>F: lock wallet:fund:<walletId> (held → throw, queue retries)
  F->>DB: BEGIN
  F->>DB: UPDATE wallet_funding SET status SETTLED WHERE id AND status IN (PENDING, PROCESSING)
  Note over F,DB: affected = 0 → already settled/failed → ROLLBACK, done (idempotent)
  F->>DB: postJournal(WALLET_FUNDING: BASE −amt allowNegative, customer +amt); set journal_id, provider_metadata
  F->>DB: COMMIT
  F-)F: notify customer (after commit)
```

The amount used is the verified amount; if it differs from an initiated row's `amount`, the verified amount is credited and a warning logged.

**Initiate:** customer only → `createWallet` → reference → existing row check → insert `PENDING` with `provider_reference = reference` (fix: set before calling Paystack) → initialize → `PROCESSING` + metadata; on provider error → `FAILED` with message.

**Fail:** `charge.failed` → conditional `PENDING|PROCESSING → FAILED` (fixes F9).

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Duplicate webhook | `webhook_events.event_id` unique | — | Skipped at ingestion |
| Two different events for one charge | Conditional status flip | One credit | `affected = 0` → no-op |
| Verify API down | Exception | Job fails | Queue retry with backoff (needs W3 fix), row stays non-terminal |
| Verified amount ≠ initiated amount | Comparison | Over/under credit risk | Credit verified amount; warn |
| Unknown depositor | No bank account match | Money unassigned | `AWAITING_APPROVAL` + critical log + ops procedure |
| Lock contention | Lock held | Job throws | Retry |
| Initialize timeout but Paystack created the charge | — | Row FAILED while user pays | Webhook still finds the row by reference; allow `FAILED → SETTLED` only via verified success? → open question §7.3 |
| BASE wallet missing | Lookup null | Nothing settles | Seed; fail closed |
| Redis down | — | Webhooks stored, not processed | Sweep re-enqueues after recovery (`webhook.md`) |

### 6. Modules & test plan

| Module | Tests |
| --- | --- |
| Funding processor `settleFunding(reference)` | Card path; transfer path; unknown depositor → AWAITING_APPROVAL; idempotent replay; verified-amount wins (integration, Paystack client faked) |
| `initiateWalletFunding` | Idempotency key replay; failed key → 400; provider error → FAILED; non-customer rejected (unit with fakes) |
| Paystack client | Kobo conversion; channel mapping (`dedicated_nuban` → BANK_TRANSFER); error mapping (unit with HTTP fixtures) |
| `createWallet` | Concurrent creates → one wallet + one account (integration) |

### 7. Open questions

1. Should cook/rider earning wallets skip NUBAN provisioning (they can't be funded)? Today every wallet creation provisions one.
2. Minimum top-up amount and Paystack fee absorption (who pays the processing fee?).
3. A charge marked `FAILED` locally (initialize timeout) later succeeds — allow `FAILED → SETTLED` on verified success, or refund manually?
4. Ops tooling for `AWAITING_APPROVAL` (admin endpoint vs SQL runbook).

### Pre-requisites

- `BASE_NGN` system wallet seeded; Paystack keys; webhook URL configured; worker running.
- Fix W1/W3 in `webhook.md` before any funding test.
