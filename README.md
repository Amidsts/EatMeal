# EatMeal
 
EatMeal is a meal preorder platform. Customers order meals ahead from cooks, riders deliver them, and payment is held until the order is delivered.
 
## Roles
 
Each account has one role. A second role needs a separate account.
 
| Role | What they do |
|---|---|
| Customer | Funds a wallet, preorders meals, receives deliveries |
| Cook | Lists dishes, fulfils orders, withdraws earnings |
| Rider | Reviews cook and rider applications; provisioned by seed or invite |

## Features
 
- **Authentication:** passwordless sign-in by email code, with JWT access tokens, refresh rotation and role-based access.
- **OTP:** verify and resend codes, with expiry, attempt and resend limits. Sensitive actions such as withdrawals and bank changes need a fresh code.
- **Onboarding:** cooks and riders apply and are approved by an admin. Incomplete applications can be resumed.
- **Dishes and listings:** cooks publish dishes for preorder. A dish with open listings cannot be archived.
- **Cart:** items are grouped by delivery date and cook.
- **Orders:** checkout and payment happen separately for each cook.
- **Wallet and payment:** customers top up by bank transfer. The balance can be spent on meals but not withdrawn. Order funds are held until delivery.
- **Delivery:** the fee is based on location, and delivery completes the order.
- **Settlement and withdrawals:** held funds are released on delivery. Cooks and riders withdraw to a bank account on demand.

## Tech stack
 
| Area | Tools |
|---|---|
| Backend | Node.js, TypeScript, Express, TypeORM, Joi |
| Data and queues | PostgreSQL, Redis (ioredis), BullMQ |
| Payments | Paystack |
