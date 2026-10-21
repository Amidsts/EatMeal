# PRD — Orders & Checkout

| | |
| --- | --- |
| Product area | Per-cook checkout, order lifecycle, cook prep actions, cancellation, expiry |
| Status | Built, with gaps |
| Source | `controllers/orders`, `routes/v1/orders`, `models/orders`, `models/order_items`, `workers/orders.ts`, `spec-document/order.md`, `cook_availability.md`, `delivery.md` §3 |
| Last updated | 2026-10-20 |

## 1. Problem Statement

A pre-order is a promise between a customer and a cook days ahead of delivery. Without a formal order, portions get double-sold, prices change after agreement, and nobody knows whether food is paid for, being cooked or on its way. Carts often span several cooks, each cooking on their own day, so one combined order doesn't match reality.

**Solution from the user's perspective:**
- *Customer:* I check out one cook's items at a time, see subtotal, service fee and delivery fee, pay within 15 minutes, and then follow my order from paid → preparing → out for delivery → delivered.
- *Cook:* I see paid orders, mark them preparing and ready; marking ready summons a rider.

## 2. Target Users

| Persona | Need | Current workaround |
| --- | --- | --- |
| Customer (primary) | Clear price, guaranteed portion, order status | Chat confirmations, screenshots of transfers |
| Cook (primary) | Know what's paid and what to cook; signal ready | Spreadsheet / notebook |
| Ops (secondary) | Stuck/expired orders resolved automatically | Manual follow-up |

**User stories**

- As a customer, I want to check out one cook's items with a delivery address, so that each cook's order is handled independently.
- As a customer, I want the price and portions locked when I place the order, so that nothing changes before I pay.
- As a customer, I want to see the fee breakdown, so that I know what I'm paying for.
- As a customer, I want my unpaid order released automatically after 15 minutes, so that I'm not stuck with it.
- As a customer, I want to list and open my orders, so that I can track them.
- As a cook, I want to mark an order preparing and then ready, so that the customer knows progress and a rider is dispatched.
- As a cook, I want to cancel a paid order I can't fulfil (well before delivery day), so that the customer isn't left waiting.
- As a customer, I want my money back when a cook cancels. *(Planned — refund v2)*

## 3. Goals & Success Metrics

| Goal | Metric | Baseline → Target | By when |
| --- | --- | --- | --- |
| Reliable checkout | Checkout error rate (non-validation) | No baseline → < 0.5% | GA |
| Payment within window | % of created orders paid before deadline | No baseline → ≥ 75% | GA + 60 days |
| Fulfilment | % of paid orders delivered | No baseline → ≥ 95% | GA + 90 days |
| No stuck inventory | Portions held by unpaid orders > 20 min | Sweep exists → 0 | GA |

**Guardrails:** cook-cancellation rate of paid orders < 3%; zero oversold portions.

## 4. Scope & Non-Goals

**In scope**
- [x] Create order from one cook's cart items, delivery address (defaults to saved location)
- [x] Server-side stock check; atomic reservation; snapshot item names/prices
- [x] Fees: service fee 10% of subtotal (half-up, 2 dp), delivery fee flat ₦500
- [x] 15-minute payment deadline; background sweep expires and releases stock
- [x] List my orders, view one order
- [x] Cook: mark preparing, mark ready (starts dispatch)
- [x] Cook cancel of a paid order before rider pickup (feature-flag gated)
- [ ] Cook cancel only until 24 h before delivery date
- [ ] Refund on cancellation

**Out of scope**
- [ ] Customer cancel after payment — **never** for M1 (cook-only)
- [ ] Pickup / self-collect delivery option — **later**
- [ ] Distance/area-based delivery fee — **later** (flat-rate by area is a TODO)
- [ ] Combined multi-cook checkout in one payment — **never** (per-cook by design)
- [ ] Order notes / special instructions — **later**

## 5. User Stories (journeys)

**J1 — Checkout.** Cart → choose cook → confirm address → order `PENDING` with breakdown and 15-min deadline → pay (PRD 7).
- Unhappy: any meal short on stock → one error listing all problem meals; nothing reserved. Cook is not a cook / buyer not a customer → rejected.

**J2 — Abandoned payment.** No payment in 15 min → order `EXPIRED`, portions returned to the meal.

**J3 — Happy fulfilment.** `PAID` → cook marks `PREPARING` → cook marks ready → `AWAITING_PICKUP` (rider dispatch, PRD 8) → `COMMUTING` → `DELIVERED`.

**J4 — Cook cancels.** Cook cancels a `PAID`/`PREPARING` order before a rider is dispatched → `CANCELLED`, portions restored.
- Unhappy: rider already involved → "order already in progress". Money stays in escrow (no refund yet).

**Order status:** `PENDING → PAID → PREPARING → AWAITING_PICKUP → COMMUTING → DELIVERED`; side exits `PENDING → EXPIRED`, `PAID/PREPARING → CANCELLED`.

## 6. Functional Requirements

| ID | Requirement | Priority | Status | Acceptance criteria |
| --- | --- | --- | --- | --- |
| ORD-FR-1 | Create an order from one cook's cart items | Must | Built | Given items from cooks A and B, When I check out A, Then an order for A's items only is created and only A's items leave the cart. |
| ORD-FR-2 | Validate all items' stock and report all failures at once | Must | Built | Given two short meals, Then one error names both; no order created. |
| ORD-FR-3 | Reserve portions atomically with order creation | Must | Built | Given concurrent checkouts for the last portion, Then exactly one order is created. |
| ORD-FR-4 | Snapshot item name, unit price, quantity, subtotal | Must | Built | Given a later price change, Then the order's amounts are unchanged. |
| ORD-FR-5 | Compute subtotal, 10% service fee, ₦500 delivery fee, total | Must | Built | Given subtotal ₦3,000, Then service ₦300, delivery ₦500, total ₦3,800. |
| ORD-FR-6 | Delivery address defaults to my saved location | Should | Built | Given no address, Then my saved location is used. |
| ORD-FR-7 | Only customers can place orders; only from real cooks | Must | Built | Given a cook account buying, Then rejected (single-role model). |
| ORD-FR-8 | Unpaid orders expire after 15 minutes and release stock | Must | Built | Given a `PENDING` order past deadline, When the sweep runs, Then it is `EXPIRED` and stock restored; a concurrently paid order is untouched. |
| ORD-FR-9 | List my orders (count) and view one of mine | Must | Built | Given another customer's order id, Then 404. |
| ORD-FR-10 | Cook marks a paid order preparing | Must | Built | Given my `PAID` order, Then `PREPARING`; repeat call returns current order. |
| ORD-FR-11 | Cook marks order ready → dispatch starts | Must | Built | Given `PAID`/`PREPARING` and my earning wallet exists, Then `AWAITING_PICKUP` and rider search begins. |
| ORD-FR-12 | Cook cancels a paid order before dispatch | Must | Partial | Given `PAID`/`PREPARING` and delivery not yet offered, Then `CANCELLED` and stock restored. **Gaps:** no check that the canceller owns the order; allowlist flag compares user ids against role names by default (nobody allowed unless flag set); the pending delivery record is not cancelled. |
| ORD-FR-13 | Cook cancel blocked within 24 h of delivery date | Must | Planned | Given delivery in 20 h, Then cancel rejected. Requires order delivery date (PRD 3). |
| ORD-FR-14 | Cancellation refunds the customer's wallet | Must | Planned | Given a cancelled paid order, Then the full total returns to the customer wallet. |
| ORD-FR-15 | Customer can cancel own `PENDING` (unpaid) order | Should | Planned | Given my unpaid order, Then `CANCELLED` and stock released (today only expiry does this). |
| ORD-FR-16 | Order carries delivery date from the cook's window | Must | Planned | Given an order placed in a window, Then it shows that window's delivery date. |

## 7. Non-functional Expectations

| Expectation | Why it matters to users |
| --- | --- |
| Exact decimal money everywhere | Customers and cooks must agree on every kobo |
| Checkout is all-or-nothing | No half-created orders or phantom reservations |
| Status changes are idempotent | Double taps don't break orders |
| Expiry sweep runs continuously | Portions aren't locked by abandoned checkouts |

## 8. UX & Design

- No order screens in `web/` yet. Needed: checkout review (breakdown, address, countdown), order list, order detail timeline, cook order queue with Preparing/Ready/Cancel, expired/cancelled states with explanation (and refund messaging once v2 ships).

## 9. Assumptions, Dependencies & Constraints

| Item | Type | Owner |
| --- | --- | --- |
| 15 minutes is enough to pay from wallet | Assumption | Product |
| Flat ₦500 delivery fee acceptable for launch | Assumption | Product |
| Payment (PRD 7), delivery (PRD 8), availability windows (PRD 3) | Dependency | Engineering |
| BullMQ/Redis for expiry sweep | Dependency | Engineering |
| Feature flag `USERS_ALLOWED_TO_CANCEL_ORDER` | Dependency | Ops |

## 10. Risks & Open Questions

| Risk / question | Owner | Status |
| --- | --- | --- |
| Cancelled paid orders aren't refunded — trust/support risk | Product | Open, high |
| Cancel lacks ownership check (ORD-FR-12) | Engineering | Open, high |
| Delivery fee by area (same LGA/state flat rate)? | Product | Open |
| Should cooks/riders also be able to buy (single vs additive role)? | Product | Open |
| `order.md` is stale vs current statuses | Engineering | Open |

## 11. Release Plan

| Phase | Audience | Criteria | Date |
| --- | --- | --- | --- |
| Alpha | Internal | ORD-FR-1…11 pass; ORD-FR-12 gaps fixed | TBD |
| Beta | Invitees | Delivery date + 24 h rule live; ops refund procedure documented | TBD |
| GA | Public | Refund on cancel (ORD-FR-14); go/no-go: Product | TBD |
