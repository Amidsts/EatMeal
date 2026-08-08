# Order system

## 1. [Write an overview for cart] 
Cart checkout is per cook

# Order Flow Overview

The order flow represents the complete lifecycle of a customer's purchase, from selecting products to final delivery. The process begins when a customer adds products to their shopping cart. 

/**
After the customer confirms the order by clicking **Place Order/Confirm Order**, the backend creates an **Order** and corresponding **Order Items**. The order is initialized with a status of **PENDING_PAYMENT**, indicating that the customer has committed to purchasing the items but payment has not yet been completed. Each order item stores a snapshot of the product information, unit price, quantity, and total price to preserve historical accuracy even if product details change later.

Immediately after the order is created, the system attempts to reserve the requested inventory. Inventory reservation temporarily holds the purchased quantities for a limited period, preventing other customers from purchasing the same stock while payment is in progress. Reservations are associated with the order and automatically expire if payment is not completed within the configured timeout period.

Next, the customer selects a payment method such as Card, Bank Transfer, or USSD. A **Payment** record is created with an initial status of **INITIATED** before redirecting the customer to the selected payment provider. Creating the payment record before redirection ensures that abandoned or failed payment attempts can still be tracked and audited. ***/

The payment provider processes the transaction and notifies the application of the outcome, typically through a secure webhook. Upon successful payment verification, the payment status is updated to **SUCCEEDED**, the order status transitions to **PAID**, and the inventory reservation is converted into a permanent stock deduction. If payment fails or expires, the payment status is updated accordingly while the order remains in **PENDING_PAYMENT** (allowing payment retries) or is eventually cancelled based on business rules. Any reserved inventory is released back into available stock.

Once payment is successful, the fulfillment process begins. The order progresses through business-specific statuses such as **PROCESSING**, **READY_FOR_SHIPMENT**, **SHIPPED**, **OUT_FOR_DELIVERY**, and finally **DELIVERED**. Additional flows such as cancellation, returns, exchanges, and refunds may occur depending on the stage of fulfillment and the organization's policies.

Throughout the lifecycle, the system records significant events—including order creation, inventory reservation, payment initiation, payment confirmation, shipment, delivery, cancellation, and refunds—in an event or timeline log. This provides a complete audit trail for customer support, operational monitoring, analytics, and customer-facing order tracking.

The order, payment, inventory, and fulfillment processes are intentionally modeled as separate but related workflows. An order represents the customer's purchase intent, payments record one or more attempts to collect funds, inventory reservations prevent overselling, and fulfillment manages the physical movement of goods. Keeping these concerns independent improves scalability, simplifies maintenance, supports payment retries and partial refunds, and provides greater flexibility as the platform evolves.


## 2. Architecture
### 2.1 High-Level Overview

```
Cart
 │
 │ Checkout
 ▼
Order Summary
 │
 │ Confirm Order
 ▼
Create Order
(status = PENDING_PAYMENT)
Create OrderItems
Reserve inventory (optional)
 │
 ▼
Payment Screen
 │
 │ User chooses payment method
 ▼
Create Payment Attempt
(status = INITIATED)
 │
 ▼
Redirect to Payment Provider
 │
 ├─────────────Success──────────────┐
 │                                  │
 ▼                                  ▼
Webhook                        User returns
 │                                  │
 ▼                                  ▼
Payment SUCCESS              Verify Payment
 │
 ▼
Order = PAID
 │
 ▼
Begin Fulfillment
 │
 ▼
Delivered
```

## 3. Data Model

**Orders**
- id: string;
- customer_id: string;
- status: PENDING | AWAITING_PAYMENT | PAID | PROCESSING | COMMUTING | DELIVERED
- delivery_fee: number;
- service_fee: number; 10% of sub_total
- delivery address //default to user's address. Could be changed on the order summary screen
- sub_total: number;
- total: number;
- currency: NGN
- delivery_address
- dispatcher_id: string
- delivered_at: Date

**OrderItems**
- id: string;
- order_id: string;
- meal_id: string;
- product_name: string;
- unit_price: number;
- quantity: number;
- sub_total: number;

**Payments** -> user's payment for an order
- id: string;
- order_id: string;
- provider: string;
- provider_reference: string;
- amount: number;
- currency: NGN
- status: PENDING | PROCESSING | SETTLED | EXPIRED | FAILED | CANCELLED | REFUNDED | DISBURSED | QUEUE_FOR_DISBURSEMENT
- error_message
- paymentMethod: CARD | BANK TRANSFER | USSD
- error_message: string

## 4. Implementation
### Backend API 
`Base Url => /api/v1/orders`

#### Create order (Place/Confirm Order)
`POST /  {cartId, cookId}`

The order is initialized with a status of **PENDING**, Each order item stores a snapshot of the product information, unit price, quantity, and total price to preserve historical accuracy even if product details change later.

Immediately after the order is created, reserve the requested inventory. Inventory reservation temporarily holds the purchased quantities for a limited period, preventing other customers from purchasing the same stock while payment is in progress. Reservations automatically expire if payment is not completed within the configured timeout period.

#### Make payment For an Order
`POST /payment {orderId, paymentMethod}`

A **Payment** record is created with an initial status of **PENDING**. Create the payment record before redirection to the active paymentProvider. This ensures that abandoned or failed payment attempts can still be tracked and audited. update payment status and order status to PROCESSING on successful response from provider. on failure, update payment status to failed and include the error_message column

#### Webhook

The payment provider processes the transaction and notifies the application of the outcome through a webhook event. Upon successful payment verification, the payment status is updated to **PAID**, the order status transitions to **PAID**, and the inventory reservation is converted into a permanent stock deduction. If payment fails or expires, the payment status is updated accordingly while the order remains in **PENDING_PAYMENT** (allowing payment retries) or is eventually cancelled based on business rules. Any reserved inventory is released back into available stock. on successful webhook event send notification to user and cook 