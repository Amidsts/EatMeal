# Order Payment (Wallet → Escrow)

| | |
| --- | --- |
| Status | Built; drift in §2 |
| PRD | `product-requirement-documents/07-payment-escrow-settlement.md` (PAY-FR-1…5, 13) |
| Code | `controllers/orders` (`payOrder`, `settlePayment`), `controllers/orders/util_order.ts` (`validateOrderPayment`), `models/{payment,ledger,journal,pendingBalance,delivery}` |
| Rules | `payment.md` (ledger invariants, system wallets) |

### 1. Summary

A customer pays for their own `PENDING`, unexpired order from their wallet balance. It is a purely internal movement — customer wallet → `ESCROW` — with no provider call and no webhook. One transaction debits the customer conditionally, writes a `PAYMENT` journal with two legs, credits escrow, settles the payment row, flips the order to `PAID`, records an `ESCROW_HOLD` earmark and creates the order's `PENDING_DISPATCH` delivery row. The amount always comes from `orders.total` server-side. Trade-off accepted: synchronous, in-request settlement (fast, simple) because no external system is involved.

#### 1.2 Goals & Non-Goals

**Goals**
- A customer is debited at most once per order, regardless of double taps, retries or tabs.
- No state where the wallet is debited without escrow credit, ledger legs and `PAID` — or vice versa.
- Insufficient balance fails cleanly and leaves the order payable until its deadline.

**Non-goals**
- Paying by card/transfer directly (wallet only; top-up is `wallet_funding.md`).
- Partial payments, split payments, tips.
- Settlement out of escrow (`delivery.md` completion) and refunds (`refund.md`).

### 2. Background

**What exists today:** `POST /v1/orders/payment {orderId}` → `validateOrderPayment` (customer role; order owned by caller; `PENDING`; deadline not passed; total > 0; already `SETTLED` → silent no-op; balance ≥ total) → redlock `wallet:pay:<customerWalletId>` → `settlePayment`.

**Current state vs design (verified 2026-10-20)**

| # | Issue | Evidence | Severity |
| --- | --- | --- | --- |
| P1 | No unique guard on `payments.order_id`; idempotency relies on the redlock + conditional `PENDING → PAID`. A losing concurrent attempt still inserts a `PENDING` payment row (later marked `FAILED`). | `payment.entity.ts` has no index | Medium |
| P2 | Journal and payment rows are created **before** the transaction; on rollback the journal is orphaned (no legs). | `settlePayment` | Medium |
| P3 | Lock held → plain `Error` → masked 500 instead of a retryable 409/400. | `payOrder` | Low |
| P4 | Already-paid order returns 200 with no body (silent); clients can't distinguish "paid now" from "was already paid". | `validateOrderPayment` returns null | Low |
| P5 | Payment-success notifications not sent (notification worker disabled). | — | Medium |
| P6 | Missing escrow system wallet surfaces as `WALLET_NOT_FOUND(undefined)` inside the tx. | `getSystemWallet` lookup-only | Blocker until seeded |

### 3. Requirements & Constraints

**Functional:** PAY-FR-1…5, 13, 14.

**Non-functional**

| Concern | Target |
| --- | --- |
| Latency | p95 < 500 ms |
| Exactly-once debit | 0 double debits; partial unique index + conditional state flip |
| Atomicity | One transaction for all writes in §5.4 step 4 |
| Lock | Redlock TTL ≤ 10 s on `wallet:pay:<walletId>` (contention optimisation only) |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  C[Customer] -->|POST /orders/payment| P[payOrder]
  P --> L[(Redis lock wallet:pay:id)]
  P --> DB[(orders, payments, wallets, journals, ledger, pending_balances, deliveries)]
  P -. after commit .-> N[notify customer + cook - planned]
```

No provider, no queue. The delivery row created here is not dispatched until the cook marks the order ready (`delivery.md`).

#### 5.2 Data model

```
payments
  id, order_id, wallet_id (customer CUSTOMER wallet), amount numeric(100,6) (= orders.total),
  currency, status PENDING | SETTLED | FAILED | REFUNDED, journal_id, error_message
  PROPOSED: UNIQUE (order_id) WHERE status <> 'FAILED'
```

Ledger (one `PAYMENT` journal, reason `order_payment`, `reference_id = payment.id`):
```
customer wallet  −total
ESCROW           +total
```

Also written: `pending_balances (ESCROW wallet, reference = order.id, ESCROW_HOLD, amount = total, HELD)`; `deliveries (order_id UNIQUE, PENDING_DISPATCH, pickup = cook profile location, dropoff = customer profile location, delivery_fee snapshot)`.

#### 5.3 Interfaces / API

| Method + path | Auth | Request | Success | Errors |
| --- | --- | --- | --- | --- |
| `POST /v1/orders/payment` | JWT + complete profile, customer | `{orderId}` | 200 `{ payment: {id, status, amount}, order: {id, status} }` (proposed; today empty 200). Repeat after success returns the same body. | 404 not your order; 400 `ORDER_NOT_AWAITING_PAYMENT`, `ORDER_PAYMENT_WINDOW_EXPIRED`, `INSUFFICIENT_WALLET_BALANCE`, `ONLY_CUSTOMERS_CAN_PAY_FOR_ORDER`, `INVALID_ORDER_AMOUNT`; 409 payment in progress (proposed) |

The amount is never accepted from the client.

#### 5.4 Key flows

```mermaid
sequenceDiagram
  actor C as Customer
  participant P as payOrder
  participant R as Redis
  participant DB as Postgres
  C->>P: {orderId}
  P->>DB: order (id, customer_id), status PENDING, deadline > now, total > 0
  P->>DB: payments for order — SETTLED? → return existing (200)
  P->>DB: customer wallet; advisory balance check
  P->>R: lock wallet:pay:<walletId> (held → 409)
  P->>DB: BEGIN
  P->>DB: INSERT payments PENDING (partial unique; conflict → return existing)
  P->>DB: UPDATE wallets SET balance = balance − total WHERE id AND balance >= total
  Note over P,DB: affected = 0 → ROLLBACK, mark attempt FAILED "insufficient balance", 400
  P->>DB: postJournal(PAYMENT: customer −total, ESCROW +total)
  P->>DB: payments → SETTLED, journal_id
  P->>DB: UPDATE orders SET status PAID WHERE id AND status = 'PENDING' (miss → ROLLBACK, 400)
  P->>DB: INSERT pending_balances ESCROW_HOLD ON CONFLICT DO NOTHING
  P->>DB: INSERT deliveries PENDING_DISPATCH ON CONFLICT (order_id) DO NOTHING
  P->>DB: COMMIT
  P->>R: unlock
  P-->>C: payment + order
  P-)P: notify (after commit, planned)
```

Changes vs code: journal + payment insert move inside the transaction (P2), partial unique index (P1), 409 for held lock (P3), response body (P4). A `FAILED` attempt row is written in a separate short transaction after rollback, for audit.

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Double tap / two tabs | Lock + partial unique + conditional `PENDING → PAID` | One debit | Loser gets existing payment or 409 |
| Insufficient balance at debit (race with another spend) | `affected = 0` | No money moves | 400; order stays `PENDING` until deadline |
| Expiry sweep wins the race | Conditional order update misses | Rollback, nothing debited | 400 `ORDER_NOT_AWAITING_PAYMENT` |
| Escrow wallet missing | Lookup null | Payment impossible | Seed system wallets; fail closed with critical log |
| Cook/customer has no location | NULL pickup/dropoff | Dispatch can't find riders | Payment still succeeds; dispatch backs off and alerts (`delivery.md`) |
| Crash after commit before response | — | Client unsure | Retry returns the existing `SETTLED` payment |
| Stuck `PENDING` payment row (crash mid-flow, pre-fix) | Sweep (proposed) | Blocks partial index | Sweep marks `FAILED` "expired" after 5 min |

### 6. Modules & test plan

| Module | Tests |
| --- | --- |
| `validateOrderPayment` | Ownership 404; status; deadline; zero total; already settled (unit with fakes) |
| `settlePayment` | Atomicity: inject failure after each step → nothing persists; legs sum to zero; escrow hold amount = total; delivery row created once (integration) |
| Concurrency | Two parallel payments for one order → one debit; two orders sharing a balance enough for one → one succeeds (integration) |

### 7. Open questions

1. Should payment also be allowed in the same request as checkout (create + pay) to reduce abandoned orders?
2. Notification copy and recipients on payment success (PRD 10).

### Pre-requisites

- `ESCROW_NGN` system wallet seeded; customer wallet exists (`POST /v1/wallet`).
- Migration: partial unique index on `payments(order_id)`.
