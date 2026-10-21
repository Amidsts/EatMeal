# PRD — Meal Catalog & Cook Availability

| | |
| --- | --- |
| Product area | Cook meal listings, stock (portions), browsing, cooking windows |
| Status | Partial |
| Source | `controllers/meal`, `routes/v1/meals`, `models/meal`, `spec-document/cook_availability.md`, `BRD.md` |
| Last updated | 2026-10-20 |

## 1. Problem Statement

Home cooks cook in batches on specific days. Selling ad hoc over chat means they either cook too much (waste) or turn customers away, and customers never know what's available or when. The cook needs to say "I'm cooking jollof on Saturday, 30 portions, order by Thursday" and have the platform enforce it.

**Solution from the user's perspective:**
- *Cook:* I list a meal with price, portion size, photo and how many portions I'll make, for my next cooking date. The app stops taking orders when I'm sold out or the deadline passes.
- *Customer:* I browse meals, see what's left, and pre-order before the cut-off.

## 2. Target Users

| Persona | Need | Current workaround |
| --- | --- | --- |
| Cook (primary) | List meals, cap portions, set cooking date and deadline | WhatsApp status / Instagram posts |
| Customer (primary) | Browse meals with price, photo, remaining portions | Asking the cook directly |

**User stories**

- As a cook, I want to add a meal with name, description, category, price, portion size and photo, so that customers know exactly what they're buying.
- As a cook, I want to cap how many portions I'll sell, so that I never oversell.
- As a cook, I want to declare my next cooking/delivery date and order deadline, so that all my orders are for one day. *(Planned)*
- As a cook, I want to edit, unpublish or mark a meal sold out, so that my listing stays accurate. *(Planned)*
- As a customer, I want to browse meals page by page, so that I can discover food.
- As a customer, I want to view all meals from one cook, so that I can order several dishes from them.
- As a customer, I want to see remaining portions, so that I know to order before it sells out.

## 3. Goals & Success Metrics

| Goal | Metric | Baseline → Target | By when |
| --- | --- | --- | --- |
| Cook supply | Active cooks with ≥ 1 listed meal per week | No baseline → 50 in Lagos | GA + 90 days |
| No overselling | Orders accepted beyond portion cap | 0 (atomic reservation) → 0 | Ongoing |
| Sell-through | % of listed portions sold per window | No baseline → ≥ 60% | GA + 90 days |

**Guardrails:** meal page load p95 < 500 ms; zero orders placed after a cook's deadline (once windows ship).

## 4. Scope & Non-Goals

**In scope**
- [x] Cook adds a meal (name, description, category, price, currency, quantity value + unit, image, max portions, optional pickup address)
- [x] Meal image upload (Cloudinary)
- [x] Browse all meals (paginated), view one meal
- [x] Remaining portions decremented atomically by orders, restored on cancel/expiry
- [ ] Cook-level availability window (delivery date + order deadline)
- [ ] Edit / unpublish / sold-out
- [ ] Meals by cook (route exists but is unreachable, see §10)

**Out of scope**
- [ ] Multiple concurrent cooking windows per cook — **later**
- [ ] Per-meal availability overrides — **later**
- [ ] Pickup (self-collect) option — **later** (delivery is the only option)
- [ ] Search, filters, categories browsing — **later**
- [ ] Admin moderation of listings — **later**

## 5. User Stories (journeys)

**J1 — Cook lists a meal.** Upload photo → fill form → submit → meal visible with `remaining = max`.
- Unhappy: price ≤ 0 or > 2 dp → rejected; non-cook → forbidden.

**J2 — Cook opens a window (planned).** Set delivery date + deadline (deadline before date, both future) → all their meals become orderable until deadline.
- Unhappy: already has an open window → rejected (replacement rules TBD).

**J3 — Customer browses.** Home → paginated meals → meal detail with photo, price, portion size, remaining.
- Empty: no meals → empty state. Sold out → shown as unavailable, cannot add to cart.

## 6. Functional Requirements

| ID | Requirement | Priority | Status | Acceptance criteria |
| --- | --- | --- | --- | --- |
| CAT-FR-1 | Only cooks can add meals | Must | Built | Given a non-cook, When adding a meal, Then access is denied. |
| CAT-FR-2 | Meal has name, description, category, positive 2-dp price, quantity value/unit (litre, pieces, packs), max portions | Must | Built | Given invalid price/unit, Then the meal is rejected. Given valid input, Then `remaining = max`. |
| CAT-FR-3 | Upload a meal image | Should | Partial | When a cook uploads, Then an image URL is returned. **Gap:** endpoint is reachable without authentication. |
| CAT-FR-4 | Browse meals with pagination | Must | Built | Given `page`/`limit`, Then that page of meals is returned. |
| CAT-FR-5 | View a single meal | Must | Built | Given a meal id, Then its details and remaining portions are returned. |
| CAT-FR-6 | View meals by cook | Must | Partial | Given a cook id, Then that cook's meals are returned. **Gap:** `GET /meals/cook` is shadowed by `GET /meals/:mealId`. |
| CAT-FR-7 | Portions can't be oversold | Must | Built | Given 1 portion left and two concurrent checkouts, Then exactly one succeeds. |
| CAT-FR-8 | Cook declares one open availability window (delivery date, order deadline) | Must | Planned | Given deadline < date, both future, no open window, Then window opens. Second open window is rejected. |
| CAT-FR-9 | Meals are orderable only inside the cook's open window | Must | Planned | Given now > deadline, When checking out, Then "order deadline has passed". Currently: any meal with stock is orderable at any time. |
| CAT-FR-10 | Window auto-closes after delivery date | Should | Planned | Given delivery date passed, Then window is closed. |
| CAT-FR-11 | Cook edits price/description/portions; unpublishes a meal | Should | Planned | When unpublished, Then it disappears from browse and can't be added to cart; existing orders unaffected. |

## 7. Non-functional Expectations

| Expectation | Why it matters to users |
| --- | --- |
| Images load fast on mobile data | Food is sold on photos |
| Exact money (no floats), 2-dp prices | Customers see the price they pay |
| Remaining portions accurate under concurrency | A sold-out promise breaks trust |

## 8. UX & Design

- Web: `MealCard.tsx`, `MealDetail.tsx`, `Home.tsx` exist (mock data in development).
- Needed: cook "add meal" form, availability-window picker, sold-out badge, "orders close in X" countdown.

## 9. Assumptions, Dependencies & Constraints

| Item | Type | Owner |
| --- | --- | --- |
| Cooks cook and deliver all orders for one day together | Assumption | Product |
| Cloudinary for images | Dependency | Engineering |
| Currency NGN | Constraint | Product |
| Migration dropping per-meal dates not generated | Constraint | Engineering |

## 10. Risks & Open Questions

| Risk / question | Owner | Status |
| --- | --- | --- |
| No time gate today — orders can be placed for meals with no cooking date | Product / Eng | Open, high |
| `/meals/cook` unreachable (route order) | Engineering | Open |
| Unauthenticated image upload (storage abuse) | Engineering | Open |
| Can a cook replace an open window early? What happens to its orders? | Product | Open |
| Should "ready" be blocked if far from the declared delivery date? | Product | Open |
| Food safety / cook vetting before listing | Product / Compliance | Open |

## 11. Release Plan

| Phase | Audience | Criteria | Date |
| --- | --- | --- | --- |
| Alpha | Seeded cooks | CAT-FR-1…7 pass; route + auth gaps fixed | TBD |
| Beta | Invited cooks | Availability window (CAT-FR-8/9) live | TBD |
| GA | All cooks | Edit/unpublish live; go/no-go: Product | TBD |

Support: cook onboarding guide (photos, portions, deadlines).
