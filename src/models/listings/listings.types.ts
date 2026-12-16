export enum ListingStatus {
  // Created by the cook, not visible to customers; every field editable.
  DRAFT = "DRAFT",
  // Published and taking orders until the order deadline.
  OPEN = "OPEN",
  // Published, but every portion is reserved; reopens if the cap is raised.
  SOLD_OUT = "SOLD_OUT",
  // Order deadline passed; no new orders, existing orders being fulfilled.
  CLOSED = "CLOSED",
  // Called off; frees the dish and delivery date for a new listing.
  CANCELLED = "CANCELLED",
  // Delivery day is over and all its orders are finished.
  COMPLETED = "COMPLETED",
}
