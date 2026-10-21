# PRD — Reviews & Favourites

| | |
| --- | --- |
| Product area | Cook ratings and reviews; favourite cooks |
| Status | Built |
| Source | `controllers/reviews`, `routes/v1/reviews`, `models/reviews`, `models/favourites`, `routes/v1/users` (favourites) |
| Last updated | 2026-10-20 |

## 1. Problem Statement

Customers buying home-cooked food from strangers need a signal of quality and hygiene, and new cooks need a way to build reputation. Customers who find a cook they love also need a quick way back to them.

**Solution from the user's perspective:** I can read a cook's reviews and average rating before ordering, leave my own review after ordering, and save cooks I like to my favourites.

## 2. Target Users

| Persona | Need | Current workaround |
| --- | --- | --- |
| Customer (primary) | Trust signal before ordering; quick return to good cooks | Friends' recommendations |
| Cook | Build reputation | Instagram comments |

**User stories**

- As a customer, I want to see a cook's average rating and number of reviews, so that I can judge quality quickly.
- As a customer, I want to read reviews, so that I know what others experienced.
- As a customer, I want to rate (1–5) and comment on a cook, so that I can share my experience.
- As a customer, I want to edit or delete my review, so that I can correct it.
- As a customer, I want to favourite and unfavourite cooks, so that I can find them again.
- As a customer, I want only people who actually ordered to review, so that reviews are trustworthy. *(Planned)*

## 3. Goals & Success Metrics

| Goal | Metric | Baseline → Target | By when |
| --- | --- | --- | --- |
| Review coverage | % of delivered orders followed by a review | No baseline → ≥ 20% | GA + 90 days |
| Trust | % of active cooks with ≥ 3 reviews | No baseline → ≥ 60% | GA + 90 days |
| Retention | Repeat orders from favourited cooks | No baseline → track | GA + 90 days |

**Guardrails:** fake/abusive review reports < 1% of reviews.

## 4. Scope & Non-Goals

**In scope**
- [x] Add a review (comment required, rating 1–5 optional) for a cook
- [x] List a cook's reviews (count), get my reviews, update, delete
- [x] Total reviews and average rating per cook
- [x] Add / remove favourite cook
- [ ] Verified-purchase reviews
- [ ] List my favourite cooks

**Out of scope**
- [ ] Meal-level (dish) reviews — **later**
- [ ] Rider ratings — **later**
- [ ] Cook replies to reviews — **later**
- [ ] Moderation tooling / report review — **later**

## 5. User Stories (journeys)

**J1 — Read reputation.** Cook profile → average rating + count → review list.
- Empty: "No reviews yet".

**J2 — Leave a review.** After delivery → rate + comment → appears on the cook's profile.
- Unhappy: missing comment → validation error; rating out of range → rejected.

**J3 — Favourite.** Tap heart on cook → saved; tap again → removed.

## 6. Functional Requirements

| ID | Requirement | Priority | Status | Acceptance criteria |
| --- | --- | --- | --- | --- |
| REV-FR-1 | Add a review for a cook | Must | Built | Given comment and rating 1–5, Then review saved for that cook. |
| REV-FR-2 | List a cook's reviews | Must | Built | Given cook id and count, Then up to count reviews returned. |
| REV-FR-3 | Get my reviews | Should | Built | Then only my reviews are returned. |
| REV-FR-4 | Edit / delete only my own review | Must | Built | Given another user's review, Then not changed. |
| REV-FR-5 | Total review count and average rating for a cook | Must | Built | Then numbers match stored reviews. |
| REV-FR-6 | Only customers with a delivered order from the cook can review | Should | Planned | Given no delivered order, Then review rejected. |
| REV-FR-7 | One review per customer per cook (or per order) | Should | Planned | Needs decision. |
| REV-FR-8 | Add / remove favourite cook | Should | Built | Repeat add is harmless; removing a non-favourite is harmless. |
| REV-FR-9 | List my favourite cooks | Should | Planned | Then I see my saved cooks. |
| REV-FR-10 | Favourite actions use state-changing HTTP methods | Should | Planned | Currently `GET` add/remove — should be POST/DELETE. |

## 7. Non-functional Expectations

| Expectation | Why it matters to users |
| --- | --- |
| Rating aggregate fast on profile/browse | Shown on every cook card |
| Reviews tied to real accounts | Trust |

## 8. UX & Design

- Needed: star rating component, review composer after delivery, cook profile reviews section, heart toggle, favourites list.

## 9. Assumptions, Dependencies & Constraints

| Item | Type | Owner |
| --- | --- | --- |
| Reviews are per cook, not per dish | Assumption | Product |
| Delivered-order data (PRD 5) for verified reviews | Dependency | Engineering |

## 10. Risks & Open Questions

| Risk / question | Owner | Status |
| --- | --- | --- |
| Anyone signed in can review any cook — fake reviews | Product | Open |
| Rating optional — averages may be based on few ratings | Product | Open |
| Review on dish vs cook vs order? | Product | Open |

## 11. Release Plan

| Phase | Audience | Criteria | Date |
| --- | --- | --- | --- |
| Alpha | Internal | REV-FR-1…5, 8 pass | TBD |
| Beta | Invitees | Verified-purchase rule (FR-6) | TBD |
| GA | Public | Moderation process defined; go/no-go: Product | TBD |
