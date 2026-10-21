# PRD — Wallet & Funding

| | |
| --- | --- |
| Product area | Closed-loop wallets, dedicated bank account (NUBAN), card/USSD/transfer top-up, payment webhooks, withdrawals |
| Status | Built (wallet + funding); Planned (withdrawal, bank linking, statement) |
| Source | `controllers/wallet`, `controllers/paystack`, `controllers/providers`, `routes/v1/wallet`, `routes/v1/paystack`, `workers/paystack.ts`, `models/{wallet,walletFunding,bankAccount,ledger,journal,webhookEvent}`, `spec-document/payment.md`, `wallet_funding.md`, `webhook.md` |
| Last updated | 2026-10-20 |

## 1. Problem Statement

Paying a stranger by bank transfer for food that arrives days later is risky for customers, and confirming "did the transfer land?" by screenshot is slow and fraud-prone for cooks. Cooks and riders also need a single place where their earnings accumulate and can be withdrawn.

**Solution from the user's perspective:**
- *Customer:* I get my own EatMeal account number. I top up by bank transfer, card or USSD, and my balance updates automatically. I pay for orders from that balance.
- *Cook/Rider:* My earnings land in my wallet after each delivery and I can withdraw them to my bank. *(Withdrawal planned)*

## 2. Target Users

| Persona | Need | Current workaround |
| --- | --- | --- |
| Customer (primary) | Easy top-up, visible balance | Direct bank transfer to cook |
| Cook | Earnings balance, payout to bank | Cook's personal account |
| Rider | Earnings balance, withdraw anytime | Cash on delivery |
| Finance/ops (secondary) | Auditable money trail, reconciliation | Bank statements |

**User stories**

- As a customer, I want a wallet with a dedicated account number, so that I can top up by transfer any time.
- As a customer, I want to top up by card or USSD, so that I can pay without a bank app.
- As a customer, I want my balance credited automatically and only once per payment, so that I trust the wallet.
- As a customer, I want to see my balance, so that I know if I can afford an order.
- As a cook or rider, I want an earnings wallet, so that I can see what I've earned.
- As a rider, I want to withdraw my balance to my bank whenever I choose. *(Planned)*
- As a cook, I want periodic payouts with a payouts history I can filter and export. *(Planned)*
- As any user, I want a transaction history. *(Planned)*

## 3. Goals & Success Metrics

| Goal | Metric | Baseline → Target | By when |
| --- | --- | --- | --- |
| Fast credit | Median time from provider success to wallet credit | No baseline → < 30 s | GA |
| Exactly-once credit | Duplicate or missing credits | No baseline → 0 | Ongoing |
| Books balance | Wallets where balance ≠ sum of ledger | No sweep yet → 0, checked daily | GA |
| Adoption | % of customers who fund within 7 days of sign-up | No baseline → ≥ 50% | GA + 90 days |

**Guardrails:** webhook ack p95 < 1 s; zero card data stored by EatMeal.

## 4. Scope & Non-Goals

**In scope**
- [x] Create wallet (type follows role: customer / cook earning / rider earning) with a provider dedicated account
- [x] Retrieve my wallet
- [x] Card/USSD top-up initiation (returns provider payment link/code)
- [x] Passive top-up by transfer to the dedicated account
- [x] Signature-verified, deduplicated, async webhook processing; re-verify with provider
- [x] Double-entry ledger with journals; system wallets BASE, ESCROW, REVENUE
- [x] Unmatched deposits held for manual approval
- [ ] Rider withdrawal to bank (min floor, one in-flight, rate limited)
- [ ] Cook batched payouts + payouts page
- [ ] Link payout bank account
- [ ] Transaction history / statement
- [ ] Balance-integrity and stuck-funding sweeps

**Out of scope**
- [ ] Withdrawing customer wallet to bank — **never** (closed loop; refunds return as credit)
- [ ] Peer-to-peer transfers — **later**
- [ ] Multiple currencies — **later** (NGN only)
- [ ] Interest/rewards on balances — **never**

## 5. User Stories (journeys)

**J1 — Wallet setup.** Complete profile → create wallet → dedicated account number shown.
- Unhappy: profile incomplete → "complete your profile" (needs real name for provider). Double tap → one wallet.

**J2 — Transfer top-up.** Customer transfers to their account number → provider webhook → balance credited → notification *(notification disabled today)*.
- Unhappy: depositor doesn't match any account → held `AWAITING_APPROVAL` for ops.

**J3 — Card/USSD top-up.** Enter amount, choose method → provider page/code → pay → credited via webhook.
- Unhappy: payment fails/expires → funding marked failed, nothing credited.

**J4 — Withdraw (planned).** Rider taps withdraw → amount ≥ minimum → transfer to linked bank → confirmed or reversed by webhook.

## 6. Functional Requirements

| ID | Requirement | Priority | Status | Acceptance criteria |
| --- | --- | --- | --- | --- |
| WAL-FR-1 | Create one wallet per user, typed by role, with a dedicated bank account | Must | Built | Given concurrent create calls, Then exactly one wallet and one account exist. |
| WAL-FR-2 | Wallet creation requires a complete profile | Must | Built | Given incomplete profile, Then 400 with actionable message. |
| WAL-FR-3 | Retrieve my wallet and balance | Must | Built | Then only my wallet is returned. |
| WAL-FR-4 | Initiate card/USSD top-up for a positive integer amount | Must | Built | Then a provider link/code is returned and a pending funding record exists; nothing credited yet. |
| WAL-FR-5 | Only customer wallets can be externally funded | Must | Built | Given a rider/cook wallet, Then funding is rejected. |
| WAL-FR-6 | Webhook verified by signature before any work | Must | Built | Given a bad signature, Then 401 and nothing stored. |
| WAL-FR-7 | Webhook stored durably, acked fast, processed async | Must | Built | Given a duplicate event id, Then it's acked and skipped. |
| WAL-FR-8 | Amounts verified against the provider's API, not the payload | Must | Built | Given a tampered payload amount, Then credit uses the provider-verified amount. |
| WAL-FR-9 | Each funding credits at most once | Must | Partial | Given two events for one reference, Then one credit. **Gap:** settlement currently always fails (`wallet_funding.md` F1–F3), so nothing is credited at all. |
| WAL-FR-10 | Credit = journal + 2 ledger legs + balance update, atomically | Must | Partial | Given a crash mid-credit, Then none of the three persist. **Gap:** journal created outside the transaction; BASE leg throws (F1, F6). |
| WAL-FR-11 | Unmatched deposits await manual approval | Must | Planned | Given unknown customer code, Then `AWAITING_APPROVAL`, no credit. Today the event is only logged (F5). |
| WAL-FR-12 | Re-enqueue stuck webhook events | Must | Planned | Given an unprocessed event older than N min, Then it is reprocessed. Sweep exists but is commented out; queue has no retries (`webhook.md` W2/W3). |
| WAL-FR-13 | Client idempotency key on top-up initiation | Should | Built | Given a retried initiate with the same `Idempotency-Key`, Then the same session is returned. |
| WAL-FR-14 | Expire stale pending top-ups | Should | Planned | Given pending > ~30 min, Then `FAILED` "expired". |
| WAL-FR-15 | Daily balance-vs-ledger integrity check with alert | Must | Planned | Given drift, Then alert raised, no silent correction. |
| WAL-FR-16 | Rider withdraws to linked bank (min amount, one in flight, rate-limited) | Must | Planned | Given a withdrawal in flight, When I tap again, Then rejected. |
| WAL-FR-17 | Cook periodic batched payouts; payouts page filter/export | Must | Planned | Given held earnings past release, Then included in next batch. |
| WAL-FR-18 | Transaction history per wallet | Should | Planned | Then I see each credit/debit with reason and date. |
| WAL-FR-19 | Payment provider switchable by flag | Could | Built | `ACTIVE_PROVIDER` flag selects the provider (Paystack only today). |

## 7. Non-functional Expectations

| Expectation | Why it matters to users |
| --- | --- |
| Ledger is append-only, never edited or deleted | Every naira is traceable |
| No card data in EatMeal systems (provider-hosted) | Minimises PCI scope and breach impact |
| Survives crashes/retries without double credit | Users never lose or gain phantom money |
| Strict authorization on wallet endpoints | Wallets are money |
| KYC/AML before payouts; legal review of holding funds | Nigerian regulation |

## 8. UX & Design

- No wallet screens yet. Needed: wallet card with account number + copy, top-up sheet (card/USSD/transfer), pending/failed top-up states, earnings view for cook/rider, withdraw flow, payouts history.

## 9. Assumptions, Dependencies & Constraints

| Item | Type | Owner |
| --- | --- | --- |
| Paystack dedicated virtual accounts + transactions + transfers | Dependency | Engineering |
| System wallets BASE/ESCROW/REVENUE seeded before go-live | Dependency | Engineering |
| Regulatory review of a closed-loop wallet holding customer funds | Dependency | Legal |
| NGN only | Constraint | Product |
| Notification worker disabled | Constraint | Engineering |

## 10. Risks & Open Questions

| Risk / question | Owner | Status |
| --- | --- | --- |
| Legal status of holding customer credit (licensing) | Legal | Open, high |
| Who reviews `AWAITING_APPROVAL` deposits, and with what tool? (no admin UI) | Ops | Open |
| Cook payout schedule (weekly? daily?) and hold period | Product | Open |
| Rider withdrawal minimum and fees | Product | Open |
| KYC level required before payout | Compliance | Open |
| Reconciliation vs provider settlement reports | Finance | Open |

## 11. Release Plan

| Phase | Audience | Criteria | Date |
| --- | --- | --- | --- |
| Alpha | Internal (Paystack test mode) | WAL-FR-1…12 pass; system wallets seeded | TBD |
| Beta | Invitees, live mode, low limits | Integrity sweep (FR-15) live; legal sign-off | TBD |
| GA | Public | Withdrawals + payouts (FR-16/17); go/no-go: Product + Finance | TBD |

Support: "my transfer hasn't reflected" runbook; manual-approval procedure.
