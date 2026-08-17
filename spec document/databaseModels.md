# Database Design

**Auth**
- id: string;
- userId: string;
- lastLoginOption: string;

**User**
- id: string;
- fullName: string;
- profile_picture: string;
- phone_number: string;
- email: string;
- isComplete: boolean
- role: COOK | DISPATCH | CUSTOMER
- bio: string;
- profileImageUrl: string;
- phoneNumber: string;
- phone_number_country_code: string;

**Meal**
- id: string;
- cook_id: string;
- meal_name: string;
- description: string;
- category: string;
- price: number;
- currency: 'NGN'
- quantity_value: number;
- quantity_unit: QuantityUnit;
- image_url: string;
- available_date: Date;
- max_orders: number;
- remaining_orders: number;
- order_deadline: Date;
- delivery_fee: number;
- next_available_date: Date;
- pickup_address: string;
- cook: UserEntity; // Many:1

**Location**
- id: string;
- latitude: number;
- longitude: number;
- country: Country;
- state: string;
- city: string;

**Otp**
- id: string;
- code: string;
- email: string;
- expire_at: Date;
- is_used: boolean;
- type: string;

**RefreshToken**
- id: string;
- userId: string;
- refreshToken: string;
- expiresAt: Date;
- revoked: boolean;

**Reviews**
- id: string;
- customer_id: string;
- cook_id: string;
- rating: number;
- comment: string;

**UserLocation**
- id: string;
- user_id: string;
- locationId: string;
- location: LocationEntity; // Many:1

**Cart**
- id: string;
- user_id: string;
- items: CartItemEntity[]; // 1:Many

**CartItems**
- id: string;
- cart_id: string;
- meal_id: string;
- cook_id: string;
- quantity: number;
- unit_price: number;
- available_date: Date;
- cart: CartEntity; // Many:1
- meal: MealEntity // Many:1

**Order**:When the user reaches the point where they are actually purchasing, you create an Order.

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

**Disbursements** -> payment to cook and dispatch for a delivered order
- id: string
- order_id: string             
- payment_id: string           
- recipient_id: string        
- recipient_role: COOK | DISPATCH
- amount: number
- currency: NGN
- status: PENDING | PAID | FAILED
- paid_at: Date | null
- user: UserEntity // Many:1
- error_message: string

**Wallets**: user's balance. topped up immediately an order is delivered
- id: string;
- user_id: number // base_ngn or user generic id
- type: USER | BASE | ESCROW | SERVICE
- balance: number
- currency: NGN

**Ledger**
- id: string
- wallet_id: string           
- amount: number    +/- 
- journal_id: string

**Journals**
- id: string
- source_type: DISBURSEMENT | WITHDRAWAL | DEPOSIT | PAYMENT | REFUND
- source_id: string 

- Record every money movement as two ledger entries
- these two ledger enteries must have the same journalId
- the sum of two ledger enteries of the same journal is zero.
- introduce system account to represent money that is not sitting in the user's wallet (e.g base_ngn)

WalletTypes meaning
- USER: user balance, topped up on a delivered order 
- ESCROW: hold fund on a successful payment via checkout, this fund is always temporary as it will be disbursed to other wallets on a delivered order
- BASE: record inflow on successful payment via checkout, and on withdrawal (outflow)
- SERVICE: collects the service fee

 when a payment settles, the money stays in the system until the order is delivered. immediately the order is delivered, fund the cook and deliverPerson's wallet. There will e two disbursement for an order, one for the cook, and one for the deliveryPerson

how to track wallet balance for users ?
how the app knows when an order is delivered ?

Cart -> checkout button -> order summary screen, user select/confirm delivery details -> make payment button -> screen to select payment options -> 'pay' button 
 ↓
order
 ↓
Payment



Let base keep track of service fee and balance on the payment gateway
chipper collects maintenance fee and credit base, during deposit, it debit the base and credit the user balance. how does the system track profit without mixing it with business money ?


//For now
hold fund 
when order delivered, send the money to the cook's linked account number

Bank_Account
id
accountNumber
accountName
bankName
bankCode
userId

Escrow

