# EatMeal — Requirements

> **Note on roles:** the brief says "two user types" but describes three (regular user, cook, delivery person). These requirements assume an **additive role model** — everyone registers as a regular user and layers on `cook` and/or `rider` roles by applying in Settings, so a single account can hold `{user, cook, rider}` simultaneously.

---

## Functional Requirements

### Authentitcation & Authorisation
- Email registration and login; email verification.
- JWT auth with refresh-token rotation.
- MFA (TOTP or SMS/email OTP), toggleable in Settings.

### Settings
- RBAC where a single account can hold multiple roles (`user`, `cook`, `rider`); role-gated access to cook/rider features.
- Role application + approval workflow (apply → pending → approved/rejected), likely manual/KYC-gated for cooks and riders.
- Profile management: display name, profile picture, contact info.
- change password

### Location & discovery
- Register and store user location (address + geocoded coordinates).
- Proximity-based cook discovery (list cooks within radius *R* of the user).
- Delivery-fee calculation from cook→user distance at order time.

### Meal listing (cook side)
- Cook creates a meal listing with a future *availability/cook date*, price, description, images.
- Preorder capacity per meal (N portions) with a *preorder cutoff time* before the cook date.
- Edit / unpublish / sold-out states.

### Cart & ordering (user side)
- Add meals to cart, adjust quantities, remove items.
- Cart may span multiple cooks, but **checkout splits per cook** into independent sub-orders, each with its own delivery fee and its own payment.
- Preorder placement locks a portion against the cook's capacity (race-safe).

### Payments & escrow
- Payment collected into the *platform's* account via Paystack/Flutterwave (funds held in escrow, not paid to the cook yet).
- Payment tied to a specific sub-order; a multi-cook checkout produces multiple independent payments.
- Idempotent payment initiation + webhook-driven confirmation (never trust client-side success).

### Fulfilment & settlement
- Order lifecycle: `pending_payment → paid → accepted → cooking → ready → assigned → picked_up → delivered → settled`.
- Rider assignment for preorders.
- Delivery-confirmation mechanism that triggers settlement.
- On confirmed delivery: credit cook's wallet (meal amount minus platform fee), credit rider's wallet (delivery fee).

### Wallet & payouts
- Per-user wallet balance for cooks and riders.
- Withdrawal request from wallet → local bank account (Paystack/Flutterwave Transfers).
- Transaction history / statement.

### Cross-cutting
- Notifications (order status, payment, payout) via push/email/SMS.
- Cancellation & refund flows.
- Ratings/reviews (marketplace-implied; scope TBD).

---

## Non-Functional Requirements

### Correctness of money
- Model the wallet as a **double-entry ledger**, not a mutable `balance` column. Every credit/debit is an immutable ledger entry; the balance is derived (or a rebuildable cached projection). This provides auditability, PSP reconciliation, and correctness under concurrency, refunds-after-payout, and retries.

### Security
- Keep card data out of your systems (PSP-hosted/tokenized flows to minimize PCI scope).
- Verify all payment webhooks by signature.
- Idempotency keys on every payment and payout.
- Strict authorization on wallet/payout endpoints.

### Consistency & concurrency
- Atomic capacity decrement to prevent overselling preorders.
- Transactional settlement (crediting two wallets + closing an order must not partially apply).
- Exactly-once processing of PSP webhooks.

### Reliability & durability
- Financial records are the source of truth — durable, backed up, never hard-deleted.
- Settlement and payout must survive process crashes (outbox pattern / durable job queue, not fire-and-forget).

### Performance
- Geospatial index for proximity queries (PostGIS `GEOGRAPHY` + GiST, or geohash) — no raw distance scans.
- Redis-backed cart/read paths.

### Scalability
- Discovery is geo-shardable.
- Read replicas for browse traffic.

### Observability
- Audit log for every state and money transition.
- Reconciliation job comparing internal ledger vs. PSP settlement reports.
- Alerting on stuck orders/payouts.

### Compliance
- KYC/AML on cooks and riders before payout is enabled.
- NDPR (Nigeria data-protection) obligations for PII and location.
- Legal review of holding customer funds in escrow (do this early).

### Maintainability & developer experience
- Functional, module-based structure.
- Clear domain boundaries: identity, catalog, ordering, payments/ledger, delivery.

---
# APP Scale (users, QPS, TPS, storage.)
## stage 1 (small scale)
- 1_000 users
- 
- 
## Stage 2 (large scale)
- 10_000_000 users


----
# Data size Calculation

---
# Highlevel Design

---
# API Design
## Authentication
- [ ] Signup-> POST   /auth/signup    Payload: { email }

- [ ] signIn-> POST   /auth/verify-email    Payload: { otp }

- [ ] POST   /auth/resend-otp    Payload: { email }

- [ ] Signin-> POST   /auth/signin    Payload: { email }

- [ ] Complete-Profile-> POST   /auth/complete-account   Payload: { email, fullName, location, phoneNumber }

- [ ] refreshToken-> POST   /auth/refresh    Payload: { refreshToken }

- [ ] Logout-> POST   /auth/logout    Payload: { refreshToken }

- [ ] forgot-password-> POST   /auth/forgot-password    Payload: { email }

- [ ] reset-password-> POST   /auth/reset-password    Payload: { newPassword }

### Protected endpoints
- [ ] change-password-> POST   /auth/change-password    Payload: { oldPassword, newPassword }

- [ ] GetProfile-> GET    /users/me    Payload: {}

- [ ] editProfile-> PATCH  /users/me    Payload: { fullName, location, phoneNumber }

---
# Database Design