# EatMeal — PRD Index

EatMeal is a meal pre-ordering marketplace: home cooks list meals for a future cooking date, customers pre-order and pay from a closed-loop wallet, riders deliver, and money is settled from escrow to cook, rider and platform on confirmed delivery.

These PRDs were reverse-engineered on 2026-10-20 from the current codebase (`Backend/src`), the client brief (`spec-document/BRD.md`), `spec-document/requirements.md` and the existing spec documents. Each requirement carries a **Status** column describing the codebase today:

- **Built** — implemented in the Backend.
- **Partial** — implemented with a known gap called out in the PRD.
- **Planned** — in the brief or a spec, not implemented.

| # | Product | PRD | Backend status |
| --- | --- | --- | --- |
| 1 | Identity & Access (auth, sessions, profile, roles) | [01-identity-and-access.md](01-identity-and-access.md) | Built, gaps |
| 2 | Location & Cook Discovery | [02-location-and-discovery.md](02-location-and-discovery.md) | Partial |
| 3 | Meal Catalog & Cook Availability | [03-meal-catalog.md](03-meal-catalog.md) | Partial |
| 4 | Cart | [04-cart.md](04-cart.md) | Built |
| 5 | Orders & Checkout | [05-orders-and-checkout.md](05-orders-and-checkout.md) | Built, gaps |
| 6 | Wallet & Funding | [06-wallet-and-funding.md](06-wallet-and-funding.md) | Built with critical defects (funding never settles), Planned (withdrawal) |
| 7 | Order Payment, Escrow & Settlement | [07-payment-escrow-settlement.md](07-payment-escrow-settlement.md) | Built (pay + settle), Planned (refund, payout) |
| 8 | Delivery & Dispatch | [08-delivery-and-dispatch.md](08-delivery-and-dispatch.md) | Built (M1) with critical defects (pickup, accept race) |
| 9 | Reviews & Favourites | [09-reviews-and-favourites.md](09-reviews-and-favourites.md) | Built |
| 10 | Notifications & Platform Controls (feature flags) | [10-notifications-and-platform-controls.md](10-notifications-and-platform-controls.md) | Partial |

## Surfaces

| Surface | State |
| --- | --- |
| `Backend/` | Express + TypeORM/Postgres (PostGIS), Redis, BullMQ workers, Paystack, Mailgun, Firebase, Cloudinary. |
| `web/` | React/Vite. Home, meal card/detail, auth and cart pages exist. |
| `mobile/` | Expo. Auth layout scaffold only. |

## Cross-product decisions still open

1. **Role model.** The brief says every account can apply to become cook and/or rider (additive roles). The code holds one `role` per user (`CUSTOMER | COOK | RIDER | ADMIN`) and `templates/note.md` says "one person per role" for now. No role-application flow exists. Affects PRDs 1, 3, 5, 8.
2. **Refunds (v2).** Cook cancel, failed delivery and no-rider-found leave customer money in escrow with no automated path back. Affects PRDs 5, 7, 8.
3. **Payouts.** Cook batched payout and rider withdrawal to bank are specified but not built; `disbursement.md` and `refund.md` are empty. Affects PRDs 6, 7.
4. **Migrations.** `src/migrations` does not exist; several schema changes (cook availability, money columns, GiST index) are designed but not generated.
