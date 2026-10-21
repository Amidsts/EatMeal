# PRD — Identity & Access

| | |
| --- | --- |
| Product area | Sign-up, sign-in, sessions, profile, roles |
| Status | Built, with gaps (see §6 Status column) |
| Source | `controllers/auth`, `controllers/otp`, `controllers/users`, `middlewares/*`, `spec-document/auth.md`, `BRD.md` |
| Last updated | 2026-10-20 |

## 1. Problem Statement

EatMeal moves real money between three kinds of people — customers, cooks and riders — so every action must be tied to a known, verified person. Today a Nigerian home cook or customer who wants to use a food marketplace usually signs up with a password they forget, or transacts over WhatsApp with no identity at all; neither gives the platform a trustworthy account to attach a wallet, a delivery address or a payout to.

**Solution from the user's perspective:** I sign up with my email (one-time code, no password) or with Google, fill in my name, phone and location once, and stay signed in securely across visits. My account decides what I can do: order food, sell food, or deliver it.

## 2. Target Users

| Persona | Need | Current workaround |
| --- | --- | --- |
| Customer (primary) | Fast, password-free sign-in; stay signed in on phone and web | Password apps; guest checkout on other platforms |
| Cook | A verified account that can receive earnings | Personal bank details shared over chat |
| Rider | A verified account tied to deliveries and earnings | Informal dispatch groups |
| Platform admin (secondary) | Know who did what; revoke access | None |

**User stories**

- As a customer, I want to sign up with just my email and a one-time code, so that I don't have to create or remember a password.
- As a customer, I want to sign in with Google, so that I can get in with one tap.
- As a new user, I want to complete my profile (name, phone, location) once, so that the app can find cooks near me and deliver to me.
- As a returning user, I want to stay signed in, so that I don't re-enter a code every visit.
- As a user, I want to log out of this device, so that someone else using it can't access my account.
- As a user, I want to upload a profile picture, so that cooks and riders recognise me.
- As a user, I want to apply to become a cook or rider from Settings, so that I can earn on the platform. *(Planned)*
- As a user, I want to turn on multi-factor authentication, so that my wallet is safer. *(Planned)*

## 3. Goals & Success Metrics

| Goal | Metric | Baseline → Target | By when |
| --- | --- | --- | --- |
| Frictionless onboarding | Sign-up → completed profile conversion | No baseline (pre-launch) → ≥ 70% | 90 days after GA |
| Fast sign-in | Median time from "send code" to signed in | No baseline → < 60 s | GA |
| Session security | Accounts with unauthorised access incidents | No baseline → 0 | Ongoing |

**Guardrails:** OTP email delivery failure rate must not exceed 2%; refresh failures that force a re-login must stay < 1% of active sessions per day.

## 4. Scope & Non-Goals

**In scope**
- [x] Email + 6-digit OTP sign-up and sign-in
- [x] Google sign-in
- [x] One-time profile completion (name, phone, country code, location)
- [x] Short-lived access token + rotating refresh session in an httpOnly cookie
- [x] Logout of the current session
- [x] Profile read (`/users/me`) and profile-picture upload
- [x] Role-gated access (customer / cook / rider / admin)
- [x] Device-token registration for push notifications

**Out of scope**
- [ ] Apple sign-in — **later** (stubbed, not implemented)
- [ ] Passwords / change-password / forgot-password — **never** (the system is password-free; `requirements.md` items are superseded)
- [ ] Multi-factor authentication — **later**
- [ ] Role application & approval (KYC) for cook/rider — **later**, needs decision on additive vs single role
- [ ] Editing name/phone after completion — **later**
- [ ] "Log out of all devices" and session list — **later**

## 5. User Stories (journeys)

**J1 — New user, email.** Enter email → receive code → enter code → profile form (name, phone, lat/lng) → signed in.
- Unhappy: wrong/expired code → "Invalid or expired OTP", can resend. Email already registered → a fresh code is sent (no duplicate account).

**J2 — Returning user, email.** Enter email → code → signed in directly (profile already complete).
- Unhappy: email unknown → "Account does not exist", prompt to sign up.

**J3 — Google.** Tap Google → if profile complete, signed in immediately; else profile form.
- Unhappy: invalid Google token → error (currently a generic 500, see §10).

**J4 — Staying signed in.** Access token expires after 15 min → client silently refreshes using the cookie → continues. After 30 days from login the session ends and the user signs in again.

**J5 — Logout.** User logs out → this device's session is revoked; other devices stay signed in.

## 6. Functional Requirements

| ID | Requirement | Priority | Status | Acceptance criteria |
| --- | --- | --- | --- | --- |
| IAM-FR-1 | Email sign-up sends a 6-digit OTP and creates the account if none exists | Must | Partial | Given a new email, When I sign up, Then an account is created and a code is emailed. Given an existing email, Then no duplicate is created and a new code is sent. **Gap:** the email send is commented out and the code is written to logs (`auth.md` A1/A2). |
| IAM-FR-2 | Email login sends an OTP only for existing accounts | Must | Built | Given an unknown email, When I log in, Then I see "Account does not exist". |
| IAM-FR-3 | OTP is single-use and expires | Must | Built | Given a code used once, When reused, Then it is rejected. Given a code older than the TTL (1 h), Then it is rejected. |
| IAM-FR-4 | OTP can be resent | Must | Built | When I request resend, Then a new code is emailed. |
| IAM-FR-5 | Google sign-in verifies the token server-side | Must | Built | Given a valid Google token, Then I'm signed in (complete profile) or routed to profile completion. |
| IAM-FR-6 | Profile completion is required once before tokens are issued | Must | Partial | Given an incomplete profile, When I verify OTP, Then I receive no session and am routed to completion. **Gap:** completion accepts any `userId` with no proof of identity. |
| IAM-FR-7 | Repeat profile completion behaves as a login | Should | Built | Given a complete profile, When completion is called again, Then fields are not overwritten and I'm signed in. |
| IAM-FR-8 | Sessions use a 15-min access token and a 30-day refresh session | Must | Built | Refresh token is only in an httpOnly, sameSite=strict cookie; never in the response body. |
| IAM-FR-9 | Refresh rotates the token on every use | Must | Partial | When I refresh, Then I get a new token and the old one stops working. **Gap:** reuse of an old token is not detected as theft; concurrent refreshes can lose a token. |
| IAM-FR-10 | Revoked or expired sessions are rejected on every request | Must | Built | Given a logged-out session, When its unexpired access token is used, Then the request is rejected. |
| IAM-FR-11 | Logout revokes only the current session | Must | Built | When I log out, Then this session ends; other sessions remain; calling logout twice is safe. |
| IAM-FR-12 | Each user holds a role that gates cook/rider/admin features | Must | Built | Given a customer, When calling a cook-only action, Then access is denied. |
| IAM-FR-13 | Profile picture upload | Should | Built | When I upload an image, Then it is stored and shown on my profile. |
| IAM-FR-14 | Register a device token for push | Should | Built | When the app starts on a device, Then its push token is saved against my account. |
| IAM-FR-15 | Apply to become a cook or rider, with pending/approved/rejected states | Must | Planned | Given a customer, When I apply, Then status is pending until an admin decides; approved unlocks the role. |
| IAM-FR-16 | Edit name, phone and display picture from Settings | Should | Planned | When I save changes, Then my profile reflects them. |
| IAM-FR-17 | Optional MFA from Settings | Could | Planned | Given MFA enabled, When signing in, Then a second factor is required. |
| IAM-FR-18 | Rate-limit OTP send/verify | Must | Planned | Given repeated requests from one email/IP, Then further requests are throttled. |

## 7. Non-functional Expectations

| Expectation | Why it matters to users |
| --- | --- |
| Sign-in feels instant; code arrives within seconds | Drop-off happens at the code step |
| No passwords or raw tokens stored (only hashes) | A breach must not expose credentials |
| Revocation effective within the access-token lifetime (≤ 15 min) | Lost phone can be cut off quickly |
| Works on web and mobile clients | Both surfaces share the API |
| NDPR compliance for name, phone, email, location | Nigerian data-protection law |

## 8. UX & Design

- Web: `web/src/pages/auth` (sign-in/up screens exist). Mobile: `mobile/src/app/(auth)` scaffold only.
- Refresh handling on web: `web/docs/refresh-token-handling.md`.
- No mockups linked yet. Needed states: code sent, code invalid/expired, resend cooldown, account not found, Google failure, profile-completion form with location permission denied.

## 9. Assumptions, Dependencies & Constraints

| Item | Type | Owner |
| --- | --- | --- |
| Users have reliable email access | Assumption | Product |
| Mailgun for OTP email | Dependency | Engineering |
| Google Identity for Google sign-in | Dependency | Engineering |
| Cloudinary for profile images | Dependency | Engineering |
| Redis holds OTPs (TTL-based) | Dependency | Engineering |
| One role per user for now (`templates/note.md`) | Constraint | Product |

## 10. Risks & Open Questions

| Risk / question | Owner | Status |
| --- | --- | --- |
| Profile completion trusts a `userId` in the body — account takeover of incomplete accounts | Engineering | Open, high |
| Refresh-token reuse not detected; concurrent refresh race | Engineering | Open |
| Google token failure returns generic 500 | Engineering | Open |
| No OTP rate limiting — email bombing / brute force of 6-digit codes | Engineering | Open, high |
| Additive roles (brief) vs single role (code)? | Product | Open |
| Who approves cook/rider applications, and what KYC is required before payouts? | Product / Compliance | Open |

## 11. Release Plan

| Phase | Audience | Criteria | Date |
| --- | --- | --- | --- |
| Alpha | Internal team | IAM-FR-1…14 pass; profile-completion gap fixed | TBD |
| Beta | Invited customers & seeded cooks (`jobs/one-off/seedCooks.ts`) | OTP rate limiting live; Google errors user-friendly | TBD |
| GA | Public | Role application (IAM-FR-15) live; go/no-go by Product | TBD |

Support needs: FAQ on "didn't get my code"; ops runbook for revoking a user's sessions.
