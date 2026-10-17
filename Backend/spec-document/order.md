# Order system

## 1. Overview
Cart checkout is per cook — an order is created from a customer's cart items belonging to a single cook.

## 2. Order Flow

1. Customer confirms checkout for a cook's items in their cart, providing a delivery address. `delivery` is currently the only supported delivery option.
2. Backend validates: cook exists and has role `COOK`, cart items exist for that cook, and stock (`remainingOrders`) covers the requested quantity. Any failure returns all problem meals in one error. (Meals no longer carry their own `availableDate`/`orderDeadline` — see `cook_availability.md` for the planned cook-level replacement, not yet implemented.)
3. Backend creates the **Order** (status `PENDING`) and its **OrderItems** in a single DB transaction, atomically reserving stock (decrementing `remainingOrders`) so concurrent checkouts can't oversell. On any failure, the transaction rolls back.
4. Checked-out items are removed from the cart; items from other cooks stay behind.
5. The order carries a 15-minute payment `deadline`. A background job (TODO) should sweep orders past their deadline and mark them `EXPIRED`, releasing reserved stock.
6. Payment flow (initiate payment) is speced below but **not yet implemented**.

```
Cart (per cook)
 │ Confirm checkout {cartId, cookId, deliveryOption, deliveryAddress?}
 ▼
Validate cook, cart items, availability, stock
 │
 ▼
Transaction: reserve stock + create Order (PENDING) + OrderItems
 │
 ▼
Remove checked-out items from cart
 │
 ▼
[Not yet implemented] Payment → PAID → fulfillment → DELIVERED
```

## 3. Data Model

**Orders**
- id: string
- customer_id: string
- cook_id: string
- status: PENDING | AWAITING_PAYMENT | PAID | PROCESSING | COMMUTING | DELIVERED | CANCELLED | EXPIRED
- delivery_option: delivery — only option currently supported
- delivery_fee: number — fixed for now
- service_fee: number — 10% of sub_total
- delivery_address: string — defaults to the customer's saved location if not supplied
- sub_total: number
- total: number
- currency: NGN
- dispatcher_id: string | null
- delivered_at: Date | null
- deadline: Date — payment deadline, set to `created_at + 15 minutes`
- created_at / updated_at: Date

**OrderItems** (snapshotted at order creation)
- id: string
- order_id: string
- meal_id: string
- product_name: string
- unit_price: number
- quantity: number
- sub_total: number

**Payments** (not yet implemented) -> user's payment for an order
- id: string
- order_id: string
- provider: string
- provider_reference: string
- amount: number
- currency: NGN
- status: PENDING | PROCESSING | SETTLED | EXPIRED | FAILED | CANCELLED | REFUNDED | DISBURSED | QUEUE_FOR_DISBURSEMENT
- payment_method: CARD | BANK_TRANSFER | USSD
- error_message: string

## 4. Backend API
`Base Url => /v1/orders`

#### Create order
`POST /  {cartId, cookId, deliveryOption, deliveryAddress?}` — `deliveryOption` must be `delivery`; `deliveryAddress` falls back to the customer's saved location if omitted.

Validates cook/stock/availability, reserves inventory, creates the order + order items in a transaction, and clears the checked-out cart items. Returns the created order with its items.

#### List my orders
`GET /?count=10`

#### Get one order
`GET /:orderId`

#### Cancel order
`PATCH /:orderId/cancel`

Only allowed while `status = PENDING`. Releases reserved stock and sets `status = CANCELLED`.

#### Not yet implemented
- `POST /payment {orderId, paymentMethod}` — create a `Payment` (status `PENDING`), redirect to provider; on success set order `AWAITING_PAYMENT`, on failure set payment `FAILED` + `error_message`.
- Payment webhook — on success, payment `SETTLED`, order `PAID`, reservation becomes a permanent deduction, notify customer + cook. On failure/expiry, release reservation.
- Expiry sweep job — mark `PENDING` orders past `deadline` as `EXPIRED` and release their reserved stock.

## Order Life Cycle
CREATED
   │
   ▼
PAYMENT_PENDING
   │
   ▼
PAID
   │
   ▼
PREPARING
   │
   ▼
READY_FOR_PICKUP
   │
   ▼
OUT_FOR_DELIVERY
   │
   ▼
DELIVERED