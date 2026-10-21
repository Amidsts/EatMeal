# PRD — Notifications & Platform Controls

| | |
| --- | --- |
| Product area | Push/email notifications; feature flags for runtime configuration |
| Status | Partial — email OTP live; push built but disabled; feature flags built |
| Source | `configs/notificationLibrary/firebase`, `configs/mailgun`, `workers/notification.ts` (disabled in `workers/index.ts`), `controllers/deviceToken`, `controllers/featureFlag`, `routes/v1/featureFlag` |
| Last updated | 2026-10-20 |

## 1. Problem Statement

A pre-order marketplace runs on timely updates: the customer needs to know their wallet was funded and their food is on the way; the cook needs to know an order was paid; the rider needs to know an offer is waiting (it expires in 25 seconds). Today only OTP emails are sent; everything else requires users to keep checking the app.

The team also needs to change operational settings — payment provider, who may cancel orders, dispatch timings — without redeploying.

**Solution from the user's perspective:**
- *All users:* I get a push notification when something about my money or order changes.
- *Ops/admin:* I can change platform settings safely, and only approved admins can.

## 2. Target Users

| Persona | Need | Current workaround |
| --- | --- | --- |
| Customer | Payment, order and delivery updates | Refreshing the app |
| Cook | New paid order, rider assigned | Checking the app |
| Rider (primary for push) | Instant offer alerts | Keeping the app open |
| Admin/ops | Runtime controls without deploy | Code change + deploy |

**User stories**

- As a user, I want my sign-in code by email, so that I can log in.
- As a rider, I want a push when I receive an offer, so that I can accept before it expires.
- As a customer, I want a push when my wallet is funded, my order is paid, picked up and delivered.
- As a cook, I want a push when an order is paid and when a rider is assigned.
- As a cook or rider, I want a push when earnings are credited or a payout is sent.
- As an admin, I want to create and update feature flags (string, integer, date, JSON, boolean, array), so that I can tune the platform live.
- As the platform, I want only whitelisted admins to create flags, so that settings can't be tampered with.

## 3. Goals & Success Metrics

| Goal | Metric | Baseline → Target | By when |
| --- | --- | --- | --- |
| Timely alerts | p95 event → push delivered | Push disabled → < 10 s | GA |
| Offer response | Offers seen before expiry | Polling only → ≥ 90% | GA + 60 days |
| Safe configuration | Unauthorised flag changes | No baseline → 0 | Ongoing |

**Guardrails:** notification opt-out rate < 10%; no PII in notification payloads beyond what the user needs.

## 4. Scope & Non-Goals

**In scope**
- [x] OTP email (Mailgun)
- [x] Device-token registration
- [x] Firebase batch push library and notification worker (disabled)
- [x] Feature flags: create (admin allowlist), update, typed readers
- [x] Flags in use: `ACTIVE_PROVIDER`, `CREATE_FEATURE_FLAG_WHITELISTED_ADMINS`, `USERS_ALLOWED_TO_CANCEL_ORDER`, `OFFER_TTL_SECONDS`, `DISPATCH_RADII_METERS`, `DISPATCH_BACKOFF_MS`, `MAX_DISPATCH_CYCLES`, `STALE_OFFER_GRACE_SECONDS`, `METERS_PER_DEGREE_LAT`
- [ ] Enable push worker and wire events (funding, payment, dispatch, offer, completion, payout)
- [ ] Notification preferences

**Out of scope**
- [ ] SMS notifications — **later**
- [ ] In-app notification inbox — **later**
- [ ] Marketing campaigns — **later**
- [ ] Flag percentage rollouts / A/B testing — **later**
- [ ] Admin dashboard UI — **later**

## 5. User Stories (journeys)

**J1 — OTP email.** Sign-up/login → email with code arrives.
- Unhappy: Mailgun failure → user sees error and can resend.

**J2 — Rider offer push (planned).** Delivery offered → push "New delivery near you, ₦500" → tap opens offer.
- Unhappy: no device token → falls back to polling.

**J3 — Flag change.** Whitelisted admin updates `OFFER_TTL_SECONDS` → new offers use the new TTL.
- Unhappy: non-whitelisted user → forbidden.

## 6. Functional Requirements

| ID | Requirement | Priority | Status | Acceptance criteria |
| --- | --- | --- | --- | --- |
| NOT-FR-1 | Email OTP codes | Must | Built | Given sign-up/login, Then the code email is sent. |
| NOT-FR-2 | Register device tokens per user | Must | Built | Then token stored and usable for push. |
| NOT-FR-3 | Push on rider offer | Must | Planned | Given an offer, Then the rider's devices get a push within seconds. |
| NOT-FR-4 | Push on wallet funded, order paid, rider assigned, picked up, delivered, cancelled | Should | Planned | Each event produces one push per recipient (idempotent). |
| NOT-FR-5 | Push on earnings credited / payout status | Should | Planned | — |
| NOT-FR-6 | Remove invalid device tokens | Should | Planned | Given a token rejected by Firebase, Then it is deleted. |
| FLG-FR-1 | Create a typed flag (whitelisted admins only) | Must | Built | Given a non-whitelisted user, Then rejected. |
| FLG-FR-2 | Update a flag's value by key (whitelisted admins only) | Must | Partial | Given a valid key, Then value updated. **Gap:** update has no admin check — any signed-in user can change any flag (e.g. payment provider, cancel allowlist). |
| FLG-FR-3 | Typed reads with safe defaults | Must | Built | Given a missing flag, Then the code default is used. |
| FLG-FR-4 | Audit trail of flag changes (who, when, old/new) | Should | Planned | — |

## 7. Non-functional Expectations

| Expectation | Why it matters to users |
| --- | --- |
| Notifications sent from events after commit, at-least-once, deduplicated | No missing or duplicate alerts |
| Flag reads cheap and cached | Read on hot paths (dispatch) |
| Flag changes restricted and auditable | They change money and dispatch behaviour |

## 8. UX & Design

- Needed: notification permission prompt, notification copy per event, deep links, settings toggle per category. Admin flag management has no UI.

## 9. Assumptions, Dependencies & Constraints

| Item | Type | Owner |
| --- | --- | --- |
| Firebase Cloud Messaging | Dependency | Engineering |
| Mailgun | Dependency | Engineering |
| Mobile app registers tokens | Dependency | Mobile |
| Outbox events (PRD 8) as notification source | Dependency | Engineering |

## 10. Risks & Open Questions

| Risk / question | Owner | Status |
| --- | --- | --- |
| Push worker disabled — riders miss 25 s offers | Engineering | Open, high |
| Which events notify whom (final matrix)? | Product | Open |
| Flag update not admin-restricted — any user can change platform settings | Engineering | Open, high |
| SMS needed for users without smartphones/data? | Product | Open |

## 11. Release Plan

| Phase | Audience | Criteria | Date |
| --- | --- | --- | --- |
| Alpha | Internal | Push worker enabled for rider offers | TBD |
| Beta | Invitees | Order lifecycle pushes; token cleanup | TBD |
| GA | Public | Full event matrix; flag audit; go/no-go: Product | TBD |
