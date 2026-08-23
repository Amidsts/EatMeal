## Background
**A closed-loop wallet:**
EatMeal runs a closed-loop electronic wallet that you top up through the available payment channels, and the value on that wallet can only be used to buy items on the platform. Customers can only preload the wallet and pay from the balance.

EatMeal provision a dedicated account details on each user's profile using the available payment provider (currently paystack), a customer can fund their wallet by bank transfer, card or USSD to that account, and the balance top-up once the transfer is confirmed. 

**Fund holding:**
EatMeal is purchasing meal on the customer's behalf, we are not the vendor and are only responsible for ordering and delivering on your behalf. The system hold platform credit, not a cash deposit Eatmeal owes to customer.
 
EatMeal is a preorder app, so cancellations (customer cancels a scheduled order; cook goes offline day-off) are routine. Cancellation is to refund back into the wallet as credit, never out to a bank.

**Cook payouts:**
Cooks do not get an instant transfer on each delivery. The cook dashboard has a dedicated Payouts page showing payout amount, date, and status, filterable and exportable by date range, settlement is periodic and batched (typically on a schedule), not a live transfer fired at delivery.

**Rider payouts:**
**Earning** is continuous and automatic. Every time a delivery is confirmed, settlement credits the rider's wallet. The rider does nothing; it just accrues.
**Withdrawing** is discrete and manual. Whenever the rider wants, they tap a button and pull their accumulated balance to their bank.

**Final Note:**
Rider and cook payout are the same transfer engine, same idempotent reference, same webhook confirm/reverse, same forward-retry on failure. The rider path only adds three things on top, all because it's user-initiated and frequent rather than scheduled and quiet: a minimum-withdrawal floor, a one-in-flight guard against double-taps, and rate limiting on the endpoint. Everything else is identical to one iteration of the cook batch loop.

**Disbursement**
The clean and consistent way to handle a cancellation is to refund back into the wallet as credit

## High Level Architecture

### Models

**Wallets**: tracks balance.
```
- id: string;
- user_id: number // base_ngn or user generic id
- type: CUSTOMER | RIDER_EARNINGS
- balance: number
- currency: NGN
```

**Bank_Account** //This is either the app assigned NUBAN or a linked payout bank account
- id
- accountNumber
- accountName
- bankName
- bankCode
- customer_code?:
- userId
- type: NUBAN | REGULAR
- provider: 
- provider_account_reference?:
- currency: NGN
- status: ACTIVE | INACTIVE

**Ledger** A ledger entry is a single, immutable record of a financial event — one line saying "this amount moved, in this direction, at this time, for this reason." You never UPDATE or DELETE — you only INSERT. The balance is a SUM.
This system use a double-entry ledger
```
- id: string
- wallet_id: string           
- amount: number    +/- 
- journal_id: string
- reference_id: string
- reason: string
```

**Journals**  the legs (two or more) in double-entries ledger that sum up to zero is grouped as a journal entry. this captures a single business event. (it is simply 2 or more ledger enteries of the same business event that sum up to 0), business events could be: order, withdrawal, disbursement etc.
```
- id: string
- source_type: DISBURSEMENT | WITHDRAWAL | DEPOSIT | PAYMENT | REFUND
- source_id: string 
```

**Payments** -> payment for meal from customer's wallet. Internal money movement
```
- id: string;
- user_id: string;
- amount: number;
- currency: NGN
- status: PENDING | PROCESSING | SETTLED | FAILED | CANCELLED | REFUNDED | DISBURSED | QUEUE_FOR_DISBURSEMENT
- error_message: string
```

**wallet_funding** Inbound wallet funding via the dedicated virtual account, funds from an external account. This involves provider API call
- id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
- provider: string;
- provider_reference: string;
- user_id           UUID NOT NULL REFERENCES users(id),
- amount            BIGINT NOT NULL CHECK (amount > 0),
- currency: NGN
- paymentMethod: CARD | BANK TRANSFER | USSD
- status            TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('pending','success','failed')),
- provider_metadata JSONB,
- error_message: string

**Transfer** -> Represents every money movement
- id: string;
- order_id: string;
- status


**Disbursements** -> : every outbound payout attempt (cook batch OR rider withdrawal). This involves provider API call
```
- id: string
- order_id: string             
- payment_id: string           
- recipient_id: string        
- recipient_role: COOK | DISPATCH
- amount: number
- currency: NGN
- status: PENDING | PAID | FAILED
- paid_at: Date | null
- provider: string;
- provider_reference: string;
- user: UserEntity // Many:1
- error_message: string
```

### Controlers
**1. Customer Top-up flow**
Customer
   │
   │ Bank transfer / Card / USSD
   ▼
Paystack
   │
   │ webhook: successful payment
   ▼
Payment Service
   │
   ├── verify webhook
   ├── create payment record
   ├── prevent duplicate processing
   │
   ▼
Financial Ledger
   │
   ├── Debit: Payment Clearing      ₦20,000
   │
   └── Credit: Customer Wallet      ₦20,000
   │
   ▼
Customer wallet balance = ₦20,000


controller payload
- orderId //read from re body
- paymentMethod // read from req body
- userId //read from login user

check order exist. throw if not
check if the status is pending. throw if not
check it hasnt expired, throw if true

obtain payment info: 'subTotal', 'deliveryFee', 'serviceFee' and 'total' from order
chose payment Provider: currently PAYSTACK
create leder enteries
send a payment initiate request to paystack

model
**Payments** -> user's payment for an order
- id: string;
- order_id: string;
- provider: string;
- reference: string; -- our generated idempotency key
- amount: number;
- currency: NGN
- status: PENDING | PROCESSING | SETTLED | EXPIRED | FAILED | CANCELLED | REFUNDED | DISBURSED | QUEUE_FOR_DISBURSEMENT
- error_message
- paymentMethod: CARD | BANK | USSD
- error_message: string
- provider_metadata

webhook_events 
- id              
- event_id        
- event_type      TEXT NOT NULL,          -- charge.success, etc.
- payload         JSONB NOT NULL,
- processed_at    TIMESTAMPTZ,
- created_at      

**Bank Accounts**
id
accountName
accountNumber
bankName
bankCode
userId