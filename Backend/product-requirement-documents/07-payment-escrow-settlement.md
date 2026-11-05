# PRD — Order Payment, Escrow & Settlement

| | |
| --- | --- |
| Product area | Paying for an order from the wallet, holding funds in escrow, splitting them on delivery, refunds |
| Status | Built (pay, escrow hold, settlement, refund on cook cancel); Planned (refund on failed delivery / no rider, payout release, reconciliation) |
| Source | `controllers/orders` (`payOrder`), `controllers/delivery` (`completeDelivery`), `models/{payment,pendingBalance,ledger,journal}`, `spec-document/order_payment.md`, `payment.md`, `delivery.md` §4.3, §4.6, §6.4 |
| Last updated | 2026-10-20 |

## 1. Problem Statement

In a pre-order marketplace, the customer pays days before receiving food. Paying the cook up front exposes the customer to no-shows; paying on delivery exposes the cook to cancellations after they've bought ingredients. Riders also need to be paid reliably for every delivery, and the platform needs its fee.

**Solution from the user's perspective:**
- *Customer:* I tap "Pay" and the order total leaves my wallet once. The money is held safely by EatMeal until my food arrives; if the cook cancels I get it back as wallet credit (`refund.md`). *(Refund on failed delivery / no rider still planned)*
- *Cook/Rider:* When the delivery is confirmed, my share is credited automatically — the cook gets the meal subtotal, the rider gets the delivery fee.

## 2. Target Users

| Persona | Need | Current workaround |
| --- | --- | --- |
| Customer (primary) | Pay once, protection until delivery | Trusting the cook |
| Cook (primary) | Guaranteed payment for delivered food | Demanding full prepayment |
| Rider | Automatic earning per delivery | Cash collection |
| Finance (secondary) | Balanced books; platform revenue | Manual |

**User stories**

- As a customer, I want to pay for an order from my wallet in one tap, so that checkout is fast.
- As a customer, I want a double tap to charge me only once, so that I'm never overcharged.
- As a customer, I want a clear "insufficient balance" message, so that I know to top up.
- As a customer, I want my money held until delivery, so that I'm protected if something goes wrong.
- As a cook, I want my subtotal credited when the delivery completes, so that I'm paid for every delivered order.
- As a rider, I want the delivery fee credited when I complete a delivery, so that I earn automatically.
- As the platform, I want the service fee credited to revenue at settlement, so that the business earns.
- As a customer, I want cook-cancelled orders refunded to my wallet (`refund.md`). Failed/no-rider orders refunded. *(Planned)*

## 3. Goals & Success Metrics

| Goal | Metric | Baseline → Target | By when |
| --- | --- | --- | --- |
| One-tap payment | Payment success rate (sufficient balance) | No baseline → ≥ 99.5% | GA |
| Exactly-once money movement | Double debits / missing settlements | No baseline → 0 | Ongoing |
| Timely settlement | Time from "delivered" to earnings credited | Same transaction → < 5 s | GA |
| Refund speed | Time from cancel/fail to refund credited | Cook cancel refunds in-transaction (shipped) → < 1 min for failed/no-rider | Refund v2 |

**Guardrails:** escrow balance must always equal the sum of `HELD` escrow holds; `ESCROW_MISMATCH` incidents = 0.

## 4. Scope & Non-Goals

**In scope**
- [x] Pay a `PENDING`, unexpired, own order from the customer wallet
- [x] Move total from customer wallet to ESCROW (journal + 2 legs), mark order `PAID`
- [x] Record an escrow hold per order; create the delivery record
- [x] On delivery completion, split escrow: cook ← subtotal, rider ← delivery fee, revenue ← service fee (4 legs)
- [x] Mark cook earnings as held pending payout release
- [x] Refund to wallet on cook cancel (`refund.md`)
- [ ] Refund to wallet on failed delivery, no rider found
- [ ] Release held cook earnings into batched payouts
- [ ] Reconciliation job (ledger vs provider)

**Out of scope**
- [ ] Paying an order directly by card/transfer (wallet only) — **never** for M1
- [ ] Partial payments / split payment with another user — **never**
- [ ] Refunds to bank — **never** (credit to wallet only)
- [ ] Tips — **later**
- [ ] Disputes / clawback after settlement — **later** (Milestone 4)

## 5. User Stories (journeys)

**J1 — Pay.** Order review → Pay → wallet debited by total → order `PAID` → cook notified *(notifications disabled)*.
- Unhappy: balance too low → "insufficient wallet balance", order stays `PENDING` until deadline. Deadline passed → rejected. Already paid → returns existing payment, no second debit. Someone else's order → 404.

**J2 — Settle.** Rider completes delivery → escrow split to cook, rider, revenue in one atomic step → order `DELIVERED`.
- Unhappy: any wallet missing or amounts don't match the hold → nothing moves, delivery stays picked-up, critical alert.

**J3 — Refund.** Cook cancels (shipped, `refund.md`) — or delivery fails / no rider (planned) — → escrow hold reversed → full total back to customer wallet → customer notified *(notifications disabled)*.

## 6. Functional Requirements

| ID | Requirement | Priority | Status | Acceptance criteria |
| --- | --- | --- | --- | --- |
| PAY-FR-1 | Pay only own, `PENDING`, unexpired orders | Must | Built | Given another's order, Then 404. Given expired, Then 400. |
| PAY-FR-2 | Amount always from the order total, never the client | Must | Built | Request carries only `orderId`. |
| PAY-FR-3 | Debit only if balance covers the total, race-safe | Must | Built | Given balance for one of two concurrent payments, Then exactly one succeeds. |
| PAY-FR-4 | At most one live payment per order; failed attempts can be retried | Must | Built | Given a double tap, Then one debit. Given a prior failure, Then retry allowed. |
| PAY-FR-5 | Payment atomically: debit, journal, 2 legs, escrow credit, payment `SETTLED`, order `PAID`, escrow hold, delivery record | Must | Built | Given a failure at any step, Then nothing persists. |
| PAY-FR-6 | Settlement on delivery completion splits escrow exactly | Must | Built | Given total ₦3,800 (sub ₦3,000, svc ₦300, del ₦500), Then cook +3,000, rider +500, revenue +300, escrow −3,800. |
| PAY-FR-7 | Settlement refuses if the hold/amounts don't match | Must | Built | Given hold ≠ total, Then `ESCROW_MISMATCH`, nothing moves. |
| PAY-FR-8 | Settlement is idempotent | Must | Built | Given a repeated complete call, Then no second split. |
| PAY-FR-9 | Cook earnings marked held until payout release | Must | Built | Then a `COOK_EARNING_PENDING` record exists per delivery. |
| PAY-FR-10 | Refund full total to customer wallet on cook cancel | Must | Built | Given a cancelled `PAID` order, Then customer +total, escrow −total, hold reversed (`refund.md`). |
| PAY-FR-11 | Refund on failed delivery / no rider found | Must | Planned | Policy for delivery fee on failed handoff TBD. |
| PAY-FR-12 | Release held cook earnings on schedule | Must | Planned | Feeds cook payouts (PRD 6). |
| PAY-FR-13 | Stuck `PENDING` payment sweep | Should | Planned | Given a payment pending > N min, Then `FAILED` "expired". |
| PAY-FR-14 | Notify customer and cook on payment and settlement | Should | Planned | Requires notifications (PRD 10). |

## 7. Non-functional Expectations

| Expectation | Why it matters to users |
| --- | --- |
| Exact decimal arithmetic (micro-unit BigInt), no floats | Every split must sum exactly |
| All money moves are single transactions | No half-paid or half-settled orders |
| Ledger append-only; corrections are new journals | Audit trail for disputes |
| Escrow treated as customer credit, not platform income | Legal and accounting correctness |

## 8. UX & Design

- Needed: pay button with balance shown, insufficient-balance → top-up shortcut, payment success screen, earnings line items for cook/rider, refund confirmation and messaging for cancelled orders (refund already lands in the wallet; UI not built).

## 9. Assumptions, Dependencies & Constraints

| Item | Type | Owner |
| --- | --- | --- |
| Customer has funded wallet (PRD 6) | Dependency | Product |
| ESCROW and REVENUE system wallets seeded; cook/rider earning wallets exist before ready/online | Dependency | Engineering |
| Delivery completion is the only settlement trigger (PRD 8) | Constraint | Product |
| Service fee 10%, delivery fee ₦500 | Constraint | Product |

## 10. Risks & Open Questions

| Risk / question | Owner | Status |
| --- | --- | --- |
| No refund on failed/no-rider orders: money stays in escrow | Product | Open, high — block GA |
| Settlement trusts rider's "delivered" self-report (no geofence/customer confirm) | Product | Open |
| Delivery fee on failed handoff: refunded or kept by rider? | Product | Open |
| Cook earnings hold period before payout | Product / Finance | Open |
| `disbursement.md` spec is empty | Engineering | Open |

## 11. Release Plan

| Phase | Audience | Criteria | Date |
| --- | --- | --- | --- |
| Alpha | Internal | PAY-FR-1…10 pass end-to-end with test wallets | TBD |
| Beta | Invitees | Manual ops refund procedure documented for failed/no-rider; alerting on critical logs | TBD |
| GA | Public | Refund on failed delivery / no rider (FR-11) live; go/no-go: Product + Finance | TBD |
