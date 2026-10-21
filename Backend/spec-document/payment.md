# Money & Ledger Model

| | |
| --- | --- |
| Status | Design of record for all money movement; current-state drift listed in §2 |
| PRDs | `06-wallet-and-funding.md`, `07-payment-escrow-settlement.md` |
| Used by | `wallet_funding.md`, `order_payment.md`, `delivery.md` (completion), `refund.md` and `disbursement.md` (not yet written) |
| Code | `models/{wallet,ledger,journal,pendingBalance,payment,walletFunding,bankAccount}`, `utils/money.ts` |

### 1. Summary

EatMeal runs a **closed-loop wallet** on a **double-entry ledger**. Real cash lives in one Paystack balance; internal wallets explain who that cash is owed to. Every business event is one *journal* with two or more *ledger legs* that sum to zero, written in the same Postgres transaction as the cached `wallets.balance` updates. The system wallet `BASE` is the counterparty only when cash crosses the Paystack boundary (funding in, withdrawal out); everything else (payment to escrow, settlement, refund) moves value between internal wallets. Trade-off accepted: a cached balance column for fast reads, kept honest by an integrity sweep instead of computing `SUM(ledger)` on every read.

#### 1.2 Goals & Non-Goals

**Goals**
- Every naira movement is traceable to exactly one journal, and every journal sums to zero.
- `wallets.balance` always equals `SUM(ledger.amount)` for that wallet.
- No user wallet ever goes negative; system clearing wallets may.
- One set of rules all money specs follow, so each spec only describes its own legs.

**Non-goals**
- Multi-currency conversion (NGN only; the schema carries `currency` for later).
- Customer withdrawal to bank (closed loop; refunds return as credit).
- Accounting exports / general ledger integration.

### 2. Background

**Business model (from the original notes):**
- Customers top up via a dedicated NUBAN (bank transfer), card or USSD, and can only spend the balance on the platform. EatMeal holds platform credit, not a cash deposit.
- Pre-order cancellations are routine; refunds go back to the wallet as credit, never to a bank.
- Cooks are paid periodically in batches (payouts page with amount/date/status, filterable/exportable). Riders accrue earnings per delivery automatically and withdraw manually whenever they want.
- Cook payout and rider withdrawal share one transfer engine (idempotent reference, webhook confirm/reverse, forward retry). Rider withdrawal adds: a minimum floor, one-in-flight guard, endpoint rate limit.

**Current state vs this design (verified 2026-10-20)**

| Area | Design | Code today | Severity |
| --- | --- | --- | --- |
| System wallets | Seeded BASE/ESCROW/REVENUE per currency | `getSystemWallet` is lookup-only; `getOrCreateSystemWallet` commented out; no seed job | Blocker for any money flow |
| BASE debit on funding | Unconditional debit (BASE may go negative) | `creditBalance(base, negateMoney(amount))` — `creditBalance` throws on non-positive amounts, so **every funding settlement rolls back** | Critical |
| Journal ↔ source link | Journal carries `event_type` + `event_id` | `journals` has only `event_type`; source linked only via ledger `reference_id` | Medium |
| Journal creation | Inside the money transaction | Created before the transaction in `payOrder` and funding (orphan journals on failure); `JournalEntity.save` (not `manager`) in completion | Medium |
| Integrity sweep | Daily balance vs ledger check | Not built | High before beta |
| Refund, payout, withdrawal | Specified here at rule level | Not built; `refund.md`, `disbursement.md` empty | GA blocker |

### 3. Requirements & Constraints

**Functional:** PRD 6 (WAL-FR-10, 15–18), PRD 7 (PAY-FR-5–12).

**Non-functional**

| Concern | Target |
| --- | --- |
| Consistency | Strong; legs + balance updates + status flip in one transaction |
| Exactness | Scale 6 decimal, BigInt micro-units; fees rounded half-up to 2 dp |
| Durability | Ledger/journal rows never updated or deleted; retained indefinitely |
| Integrity | Drift between balance and ledger detected within 24 h; alerted, never auto-corrected |
| Concurrency | No read-modify-write on balances; conditional SQL only |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  PSB[(Paystack balance - real cash)]
  BASE[BASE - asset / clearing]
  CUST[CUSTOMER wallets]
  ESC[ESCROW]
  COOK[COOK_EARNING wallets]
  RIDE[RIDER_EARNINGS wallets]
  REV[REVENUE]
  PSB -. mirrors .- BASE
  BASE -->|funding| CUST
  CUST -->|order payment| ESC
  ESC -->|settlement: subTotal| COOK
  ESC -->|settlement: deliveryFee| RIDE
  ESC -->|settlement: serviceFee| REV
  ESC -.->|refund - planned| CUST
  COOK -.->|payout - planned| BASE
  RIDE -.->|withdrawal - planned| BASE
  REV -.->|withdrawal - planned| BASE
```

**Mental model:** Paystack knows EatMeal holds ₦X. The ledger partitions that ₦X into buckets of meaning: customer credit, escrow for undelivered orders, cook/rider earnings, platform revenue. The buckets live in our books; the cash lives in one provider balance.

**Sign convention:** `BASE` is an asset — a negative `BASE` balance of −₦X means ₦X of real cash is held. Wallets are liabilities — a positive balance means we owe that holder. Debit = negative leg, credit = positive leg.

#### 5.2 Data model

```
wallets
  id uuid PK
  user_id varchar        -- user uuid, or synthetic '<TYPE>_<CURRENCY>' for system wallets (e.g. ESCROW_NGN)
  type CUSTOMER | COOK_EARNING | RIDER_EARNINGS | BASE | ESCROW | REVENUE
  balance numeric(100,6) -- cache of SUM(ledger.amount)
  currency NGN
  UNIQUE (user_id, type, currency)

journals
  id uuid PK
  event_type WALLET_FUNDING | PAYMENT | REFUND | DISBURSEMENT | WITHDRAWAL
  event_id uuid          -- PROPOSED: the source row (wallet_funding / payment / delivery / payout id)

ledger                   -- insert-only
  id uuid PK
  wallet_id uuid
  journal_id uuid
  amount numeric(100,6)  -- signed
  reference_id varchar   -- source id for tracing
  reason varchar(100)    -- wallet_funding | order_payment | delivery_disbursement | refund | withdrawal
  INDEX (wallet_id), INDEX (journal_id), INDEX (reference_id)   -- PROPOSED

pending_balances         -- earmarks inside a wallet's balance, not money movements
  wallet_id, reference_id, reason ESCROW_HOLD | COOK_EARNING_PENDING,
  amount, status HELD | RELEASED | REVERSED, released_at
  UNIQUE (wallet_id, reference_id, reason)

bank_accounts            -- NUBAN (dedicated funding account) or REGULAR (payout destination)
  user_id, account_number, account_name, bank_name, bank_code, customer_code,
  type NUBAN | REGULAR, provider, provider_account_reference, currency, status ACTIVE | INACTIVE, details jsonb
```

**Wallet type per role** (`createWallet` uses `WalletType[user.role]`): CUSTOMER → `CUSTOMER`, COOK → `COOK_EARNING`, RIDER → `RIDER_EARNINGS`. Only `CUSTOMER` wallets accept external funding.

**Invariants**
1. For every journal: `SUM(ledger.amount WHERE journal_id) = 0`.
2. For every wallet: `balance = SUM(ledger.amount WHERE wallet_id)`.
3. User wallets: `balance >= 0` (enforced by conditional debit).
4. `ESCROW.balance = SUM(pending_balances.amount WHERE reason = ESCROW_HOLD AND status = HELD)`.
5. Ledger and journal rows are never updated or deleted; corrections are new journals.

**Event catalogue (legs per journal)**

| Event | Journal type | Legs | Counterparty | Spec |
| --- | --- | --- | --- | --- |
| Funding ₦5,000 | WALLET_FUNDING | BASE −5,000; customer +5,000 | BASE (cash in) | `wallet_funding.md` |
| Order payment ₦3,800 | PAYMENT | customer −3,800; ESCROW +3,800 | internal | `order_payment.md` |
| Settlement | DISBURSEMENT | ESCROW −3,800; cook +3,000; rider +500; REVENUE +300 | internal | `delivery.md` |
| Refund (planned) | REFUND | ESCROW −total; customer +total; hold → REVERSED | internal | `refund.md` |
| Withdrawal / payout (planned) | WITHDRAWAL | earning wallet −x; BASE +x | BASE (cash out) | `disbursement.md` |

#### 5.3 Interfaces / API

Internal module interface (proposed `controllers/ledger`, a deep module all money flows call):

```ts
postJournal(manager: EntityManager, input: {
  eventType: EventType;
  eventId: string;
  reason: string;
  legs: { walletId: string; amount: string; allowNegative?: boolean }[];
}): Promise<JournalEntity>
```

Behaviour: rejects unless legs sum to exactly zero; creates the journal and legs with `manager`; applies each leg with a conditional debit (`balance >= -amount`, unless `allowNegative` — only BASE) or an unconditional credit; throws on any `affected !== 1`. This replaces the hand-written legs in funding, payment and completion and removes the `creditBalance(negative)` bug class.

Wallet HTTP endpoints are in `wallet_funding.md`.

#### 5.4 Key flows

Each event's flow lives in its own spec. All of them share this shape:

```mermaid
sequenceDiagram
  participant F as Flow (funding / pay / settle)
  participant DB as Postgres (one transaction)
  F->>F: validate state, resolve wallets (outside tx)
  F->>DB: BEGIN
  F->>DB: conditional state flip of the source row (idempotency anchor)
  F->>DB: postJournal(legs) — journal, legs, balance updates
  F->>DB: earmarks (pending_balances) + downstream rows
  F->>DB: COMMIT
  F->>F: after commit: enqueue / notify
```

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| System wallet missing | `getSystemWallet` returns null | Flow fails closed (400 + critical log) | Seed migration; never lazily insert bare wallets |
| Legs don't sum to zero | `postJournal` guard | Transaction refused | Unit-tested guard |
| Concurrent debits on one wallet | Conditional `UPDATE … WHERE balance >= :amount` | One succeeds, other fails cleanly | Redlock per wallet as contention optimisation only |
| Crash mid-transaction | — | Nothing persists | Single transaction per event |
| Balance drift (bug, manual SQL) | Integrity sweep | Wrong balance shown | Alert, investigate; no silent fix |
| Provider reversal after credit (chargeback) | Webhook | Customer may have spent the credit | New REVERSAL journal; may push wallet negative → needs policy (open question) |

### 6. Modules & test plan

| Module | Tests |
| --- | --- |
| `postJournal` (proposed) | Rejects non-zero-sum legs; rejects user-wallet overdraft; allows BASE negative; all-or-nothing on any leg failure (integration, real Postgres) |
| `utils/money.ts` | See `sysDesign.md` §6 |
| Integrity sweep (proposed) | Detects a seeded drift; ignores system wallets' sign; reports, never mutates |
| Fee split | `subTotal + serviceFee + deliveryFee == total` for sampled baskets, rounding edge cases (e.g. ₦3,333.33 × 10%) |

### 7. Open questions

1. Chargeback on a funded-then-spent balance: allow negative customer wallet, or debit platform revenue?
2. Cook payout schedule and hold period; rider withdrawal minimum and fees (feeds `disbursement.md`).
3. Should `journals.event_id` be added now (migration) or keep `ledger.reference_id` as the only link?
4. Reconciliation against Paystack settlement reports — frequency and owner.

### Pre-requisites

- Seeded `BASE_NGN`, `ESCROW_NGN`, `REVENUE_NGN` wallets (`pre-testing-checklist.md` §3).
