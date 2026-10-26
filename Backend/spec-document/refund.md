# Refund on Cook Cancel

| | |
| --- | --- |
| Status | Proposed |
| PRD | `product-requirement-documents/05-orders-and-checkout.md` (ORD-FR-12, ORD-FR-14), `07-payment-escrow-settlement.md` |
| Code | `controllers/orders` (`cancelOrder`), `controllers/orders/util_order.ts` (`validateOrderCancellation`), `controllers/delivery` (`markOrderReady`), `routes/v1/orders`, `models/{payment,pendingBalance,ledger,journal,wallet,delivery}` |
| Related | `order.md` (O1–O5), `order_payment.md` (the debit this reverses), `delivery.md` (D5, D12), `payment.md` |

### 1. Summary

When a cook cancels a paid order before marking it ready, the full order total moves from ESCROW back to the customer's wallet in the same transaction that cancels the order and its delivery. The refund is a mirrored double-entry journal (`REFUND`) against the original payment, every state change is a conditional update, and the escrow hold is marked `REVERSED`. Trade-off accepted: cancel is only allowed while the delivery is `PENDING_DISPATCH`, so no rider or offer cleanup is needed; cancels after "ready" stay an ops case until M2.

#### 1.2 Goals & Non-Goals

**Goals**
- A cancelled paid order always returns `order.total` to the customer wallet, atomically with the cancel. No state where the order is `CANCELLED` and escrow still holds the money.
- Ledger invariant holds after every refund: journal legs sum to 0; `wallets.balance = SUM(ledger.amount)` for escrow and customer.
- Only the order's own cook can cancel; customers cannot.
- Cancel and "ready" on the same order: exactly one wins.
- Re-cancel is idempotent: 200, no new ledger rows.

**Non-goals**
- Cancel after "ready" (delivery `OFFERING`/`ASSIGNED`/`AT_COOK`) — supersedes the wider window proposed in `order.md` §5.4 and `delivery.md` pre-pickup list.
- Refund on `FAILED` delivery or no-rider-found (M2; reuses `refundOrderPayment`).
- Customer cancel (paid or unpaid, ORD-FR-15).
- 24 h cancel rule (needs `delivery_date`, `cook_availability.md`).
- Partial refunds, fee retention, refund to card/bank.
- Notifications to the customer.

### 2. Background

`cancelOrder` today (`controllers/orders/index.ts`):
- Flips order `PAID|PREPARING → CANCELLED` and releases stock, then logs `paid order cancelled by cook, escrow not refunded`.
- Leaves: ESCROW balance unchanged, `pending_balances` `ESCROW_HOLD` row `HELD`, payment `SETTLED`, delivery `PENDING_DISPATCH`.

`validateOrderCancellation` (`util_order.ts`):
- Compares `userId` against flag `USERS_ALLOWED_TO_CANCEL_ORDER`, whose default is role names → nobody can cancel (O2).
- No ownership check (O1). Route sits before `ensureUserIsACook` (O3).

`markOrderReady` (`controllers/delivery/index.ts`):
- Updates delivery → `OFFERING` by id only, no status guard (D5).
- Saves the outbox row without `eventType` (NOT NULL) → transaction fails, so "ready" currently never succeeds.

Why now: PRD 07 promises customers their money back; with O1/O2 fixed, cook cancel becomes reachable and every cancel strands money in escrow with no ledger exit.

### 3. Requirements & Constraints

**Functional:** PRD 05 ORD-FR-12 (cook cancel before dispatch), ORD-FR-14 (full total back to wallet). PRD 07 refund checkbox for cook cancel.

**Non-functional**

| Concern | Target |
| --- | --- |
| Atomicity | Order, delivery, payment, hold, ledger, both balances, stock — one DB transaction |
| Money | Exact decimal via `utils/money.ts`; refund amount = `payment.amount` (== `order.total`) |
| Consistency | Every status write conditional on expected prior status; `affected !== 1` → rollback |
| Latency | p95 < 300 ms |
| Lock order | Delivery row before order row (same as `markOrderReady`) to avoid deadlock |

### 5. Proposed Design

#### 5.1 Architecture overview

```mermaid
flowchart LR
  K[Cook] -->|PATCH /v1/orders/cancel/:orderId| R[orders router + ensureUserIsACook]
  R --> CO[cancelOrder orchestrator]
  CO --> P[canCookCancel - pure policy]
  CO -->|txn| RF[refundOrderPayment]
  CO -->|txn| DB[(orders, deliveries, meals)]
  RF --> DB2[(journals, ledger, wallets, payments, pending_balances)]
```

| Module | Responsibility |
| --- | --- |
| `canCookCancel(order, delivery, cookId)` | Pure. Returns `{ ok: true }`, `{ ok: true, alreadyCancelled: true }`, or `{ ok: false, reason, status }`. Rules: order exists and `order.cookId === cookId` (else 404); `CANCELLED` → alreadyCancelled; status ∈ `CANCELLABLE_ORDER_STATUSES` (`PAID`, `PREPARING`) else 400; delivery `PENDING_DISPATCH` else 400 `ORDER_ALREADY_IN_PROGRESS`. Replaces `validateOrderCancellation`. |
| `refundOrderPayment(manager, { order, payment, escrowWallet })` | Deep module. Moves `payment.amount` escrow → `payment.walletId` with journal + 2 ledger legs, payment `SETTLED → REFUNDED`, hold `HELD → REVERSED`. Knows nothing about why the refund happens; M2 FAILED/no-rider paths call it unchanged. Throws on any guard miss. |
| `cancelOrder(cookId, orderId)` | Orchestrator: load order (+items), delivery, settled payment, escrow wallet → `canCookCancel` → one transaction (delivery, order, `refundOrderPayment`, `releaseInventory`) → log. |

Sync only. No queue; refund is internal ledger movement, no external provider.

#### 5.2 Data model

No schema change. Uses existing:

| Table | Write |
| --- | --- |
| `deliveries` | `PENDING_DISPATCH → CANCELLED` |
| `orders` | `PAID|PREPARING → CANCELLED` |
| `journals` | 1 row, `event_type = REFUND` (enum already exists) |
| `ledger` | 2 rows: escrow `−amount`, customer `+amount`; `reference_id = payment.id`, `reason = 'order_refund'` |
| `wallets` | escrow `balance − amount` (guarded `balance >= amount`), customer `balance + amount` |
| `payments` | `SETTLED → REFUNDED` (enum exists) |
| `pending_balances` | escrow `ESCROW_HOLD` for `reference_id = order.id`: `HELD → REVERSED` (enum exists) |
| `meals` | `remaining_orders + qty` per item (existing `releaseInventory`) |

New model method: `PendingBalanceEntity.reverse(manager, { walletId, referenceId, reason })` — same shape as `release()`, sets `REVERSED`, returns `affected === 1`.

Removed: flag key `USERS_ALLOWED_TO_CANCEL_ORDER`, error `USER_NOT_ALLOWED_TO_CANCEL_ORDER`.

#### 5.3 Interfaces / API

| Method + path | Actor | Success | Errors |
| --- | --- | --- | --- |
| `PATCH /v1/orders/cancel/:orderId` | cook (moved behind `ensureUserIsACook`) | 200 order (`CANCELLED`) | 404 not found / not your order; 400 `ORDER_NOT_CANCELLABLE_BY_USER` (status); 400 `ORDER_ALREADY_IN_PROGRESS` (delivery past `PENDING_DISPATCH`); 403 non-cook (middleware); 500 data bug (paid order with no settled payment / no escrow wallet / escrow short) |

Idempotency: already `CANCELLED` → 200 with order, no writes. Path unchanged (the `/cook/orders/...` move in `order.md` stays separate).

`markOrderReady` contract change: delivery update guarded `WHERE status = 'PENDING_DISPATCH'`; outbox row gets `eventType = DELIVERY_READY_FOR_DISPATCH`. A cancelled order → existing 400 from `validateOrderReadyForDispatch`.

#### 5.4 Key flows

**Happy path**

```mermaid
sequenceDiagram
  participant K as Cook
  participant C as cancelOrder
  participant DB as Postgres
  K->>C: PATCH cancel/:orderId
  C->>DB: load order+items, delivery, SETTLED payment, ESCROW wallet
  C->>C: canCookCancel → ok
  C->>DB: BEGIN
  C->>DB: UPDATE deliveries SET CANCELLED WHERE order_id AND status=PENDING_DISPATCH
  C->>DB: UPDATE orders SET CANCELLED WHERE id AND cook_id AND status IN (PAID,PREPARING)
  C->>DB: INSERT journals (REFUND)
  C->>DB: UPDATE wallets escrow SET balance-=amt WHERE balance>=amt
  C->>DB: UPDATE wallets customer SET balance+=amt
  C->>DB: INSERT ledger (escrow −amt, customer +amt)
  C->>DB: UPDATE payments SET REFUNDED WHERE id AND status=SETTLED
  C->>DB: UPDATE pending_balances SET REVERSED WHERE escrow/order/ESCROW_HOLD AND status=HELD
  C->>DB: UPDATE meals SET remaining+=qty (mealId order)
  C->>DB: COMMIT
  C-->>K: 200 order CANCELLED
```

Any `affected !== 1` → throw → ROLLBACK; nothing moved.

**Race: ready vs cancel.** Both update the delivery row first, conditional on `PENDING_DISPATCH`. Postgres row lock serializes them; the second sees 0 rows. If cancel loses → rollback, re-read order; respond 400 `ORDER_ALREADY_IN_PROGRESS`. If ready loses → its existing error path.

**Race: double cancel.** Second txn's delivery update hits 0 rows → rollback → re-read order; if `CANCELLED` → 200 (idempotent), else 400.

#### 5.5 Failure modes & edge cases

| Failure | Detection | Impact | Mitigation |
| --- | --- | --- | --- |
| Ready and cancel concurrent | Conditional delivery update `affected = 0` | One loses | Same lock order; loser re-reads and returns 400/200 |
| Double cancel | Same | — | Idempotent 200 |
| PAID order with no `SETTLED` payment | Payment lookup null | Cannot refund | 500 + `logger.error critical`; no state change |
| ESCROW wallet missing | `getSystemWallet` null | Cannot refund | 500 before txn; seed system wallets (`pre-testing-checklist.md` §3) |
| Escrow balance < amount | `debitBalance` false | Ledger drift upstream | Rollback, 500, critical log (should be impossible if every escrow credit has a hold) |
| Hold row missing / not `HELD` | `reverse` false | Pay/settle drift | Rollback, 500, critical log |
| Customer wallet missing | `creditBalance` false | — | Rollback, 500 |
| DB down mid-txn | Txn error | None committed | Cook retries; idempotent |
| Escrow row is hot (every pay/settle/refund updates it) | Lock wait time | Latency under load | Accepted for M1; sharded escrow later |
| Deadlock | Postgres `40P01` | One txn aborted | Fixed lock order (delivery → order → wallets by fixed order: escrow then customer) |

### 6. Modules & test plan

No test runner in Backend; verification is manual (curl + SQL) on a dev DB with system wallets seeded and a customer wallet funded directly (wallet funding path is broken separately — grill bugs #1–#3).

| # | Scenario | Expect |
| --- | --- | --- |
| 1 | Owner cook cancels `PAID` order | 200; order + delivery `CANCELLED`; payment `REFUNDED`; hold `REVERSED`; customer balance +total; escrow −total; stock restored |
| 2 | Same for `PREPARING` | Same as 1 |
| 3 | Ledger check | 2 rows for journal, `SUM = 0`; `SELECT SUM(amount) FROM ledger WHERE wallet_id = X` == `wallets.balance` for escrow and customer |
| 4 | Cancel again | 200; ledger row count unchanged |
| 5 | Other cook | 404 |
| 6 | Customer | 403 |
| 7 | Mark ready, then cancel | 400 `ORDER_ALREADY_IN_PROGRESS`; balances unchanged |
| 8 | Ready + cancel fired concurrently (two curls) | Exactly one 2xx; state consistent with winner |
| 9 | Two cancels concurrently | Both 200; one refund |
| 10 | Delete escrow hold row, cancel | 500; nothing changed |

### 7. Open questions

1. Cancel after "ready": ops procedure until M2 (manual reversal must still go through a journal, not raw balance edits).
2. Should `PREPARING` cancels carry a cook penalty (cook-cancel-rate guardrail < 3%, PRD 05)?
3. Customer notification on refund — blocked on notification worker (currently disabled).
4. `CLAUDE.md` references a `code-implementation` skill that does not exist in `.claude/skills/`; Tier-3 review process for this change needs a home.

