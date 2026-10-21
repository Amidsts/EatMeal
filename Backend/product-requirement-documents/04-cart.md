# PRD — Cart

| | |
| --- | --- |
| Product area | Customer cart across one or more cooks |
| Status | Built |
| Source | `controllers/carts`, `routes/v1/carts`, `models/cart`, `models/cartItem`, `web/src/store/cartSlice.ts`, `spec-document/cart.md` |
| Last updated | 2026-10-20 |

## 1. Problem Statement

Customers want to collect several dishes — sometimes from several cooks — before paying, and come back later without losing their selection. A slow, server-round-trip-per-click cart feels broken on Nigerian mobile networks.

**Solution from the user's perspective:** I tap + and − and the cart updates instantly; my cart is still there on another visit or device; I'm told immediately if a dish is sold out or I've asked for more than is left.

## 2. Target Users

| Persona | Need | Current workaround |
| --- | --- | --- |
| Customer (primary) | Fast, persistent cart; multi-cook | Mental list / chat messages |

**User stories**

- As a customer, I want to add a meal to my cart with one tap, so that ordering is quick.
- As a customer, I want to change quantities or remove items, so that I get exactly what I want.
- As a customer, I want my cart saved to my account, so that it survives a refresh or a new device.
- As a customer, I want to be warned when I exceed remaining portions, so that I don't try to order what isn't available.
- As a customer, I want items from different cooks in one cart, so that I can shop freely and check out per cook.

## 3. Goals & Success Metrics

| Goal | Metric | Baseline → Target | By when |
| --- | --- | --- | --- |
| Instant feel | Time from tap to UI update | Optimistic (~0 ms) → keep < 100 ms | Ongoing |
| Cart → order conversion | % of carts that reach an order | No baseline → ≥ 35% | GA + 60 days |
| No lost edits | Edits lost after refresh | No baseline → < 0.5% | GA |

**Guardrails:** sync failures must not silently drop items; server load from cart sync ≤ 1 write per 5 s per active user.

## 4. Scope & Non-Goals

**In scope**
- [x] One cart per user, created lazily
- [x] Batched add/update/remove (`quantity: 0` = remove)
- [x] Get cart with live total from current meal prices
- [x] Check whether a meal is in my cart
- [x] Optimistic client with 5 s debounced sync, local persistence, flush on tab hide

**Out of scope**
- [ ] Price lock in the cart (price is read live; snapshotted only at order creation) — **never** for cart
- [ ] Guest (signed-out) cart — **later**
- [ ] Server-side stock enforcement at add time — **later** (enforced at checkout)
- [ ] Saved-for-later / wishlists — **later** (see favourites, PRD 9)

## 5. User Stories (journeys)

**J1 — Add & adjust.** Tap + → item appears/increments instantly → after 5 s idle, synced to server.
- Unhappy: exceeds remaining → inline "Only N available", no change. Sold out → "out of stock".
- Unhappy: network fails → edits kept locally, retried on next flush.

**J2 — Return later.** Open app → server cart loaded once → unsynced local edits win over server values.

**J3 — Leave mid-edit.** Close tab → pending edits sent with a keep-alive request.

**J4 — Checkout.** Cart grouped by cook → checkout one cook's items (PRD 5) → those items removed, others stay.

## 6. Functional Requirements

| ID | Requirement | Priority | Status | Acceptance criteria |
| --- | --- | --- | --- | --- |
| CART-FR-1 | One cart per signed-in, complete-profile user | Must | Built | Given a new user, When cart is first accessed, Then exactly one cart exists. |
| CART-FR-2 | Batch set quantities for many meals in one request | Must | Built | Given `[{mealId, qty}]`, Then each line is inserted/updated; `qty 0` removes it. |
| CART-FR-3 | No duplicate lines per meal | Must | Built | Given two concurrent adds of one meal, Then one line exists. |
| CART-FR-4 | Unknown meals are ignored | Must | Built | Given a non-existent meal id, Then it isn't added. |
| CART-FR-5 | Get cart with total | Must | Built | Then items and total (from current prices) are returned. |
| CART-FR-6 | Check a meal in my cart | Should | Built | Given meal not in cart, Then 404; meal doesn't exist, Then 422. |
| CART-FR-7 | Client blocks quantities above remaining portions | Must | Built | Given remaining 3, When I add a 4th, Then I see "Only 3 available". |
| CART-FR-8 | Unsynced edits survive refresh and tab close | Must | Built | Given a pending edit, When I refresh, Then it's still shown and later synced. |
| CART-FR-9 | Report per-item sync failures to the client | Should | Partial | Server returns reasons for clamped/rejected lines, but per-line DB errors are swallowed, one unknown meal fails the whole batch with 500, and the web client ignores the reasons (`cart.md` C2–C4). |
| CART-FR-11 | Remove a sold-out meal from the cart | Must | Partial | Given a sold-out meal in my cart, When I remove it, Then it's removed. **Gap:** removal of a sold-out meal is rejected (`cart.md` C1). |
| CART-FR-10 | Each cart line remembers its cook | Must | Built | Enables per-cook checkout grouping. |

## 7. Non-functional Expectations

| Expectation | Why it matters to users |
| --- | --- |
| UI never waits on the network for cart edits | Slow mobile networks |
| Edits batched/debounced | Battery, data and server cost |
| Customer id always from the session, never the body | No editing other people's carts |

## 8. UX & Design

- Web: `web/src/pages/cart`, `cartSlice.ts`, sync middleware. Flows in `spec-document/cart.md` §2.3–2.4.
- Needed states: empty cart, per-item stock error, price-changed notice, grouped-by-cook view.

## 9. Assumptions, Dependencies & Constraints

| Item | Type | Owner |
| --- | --- | --- |
| Price changes between add and checkout are acceptable (shown at checkout) | Assumption | Product |
| Redux client store; localStorage available | Dependency | Web |
| Mobile client must replicate sync behaviour | Dependency | Mobile |

## 10. Risks & Open Questions

| Risk / question | Owner | Status |
| --- | --- | --- |
| Silent per-item failures (CART-FR-9) | Engineering | Open |
| Stale stock in client until checkout | Product | Accepted |
| Should cart items be cached on the client at all (`web/note.txt` TODO)? | Web | Open |
| Notify customer when a cart meal's price changes? | Product | Open |

## 11. Release Plan

| Phase | Audience | Criteria | Date |
| --- | --- | --- | --- |
| Alpha | Internal | Add-to-cart testing (`web/note.txt`) done | TBD |
| Beta | Invitees | CART-FR-9 fixed | TBD |
| GA | Public | Mobile parity; go/no-go: Product | TBD |
