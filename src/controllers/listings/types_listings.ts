export type CreateListingInput = {
  dishId: string;
  deliveryDate: string;
  orderDeadline: string;
  pickupWindowStart: string;
  pickupWindowEnd: string;
  price?: number;
  maxPortion: number;
  maxPortionsPerOrder: number;
};

export type ListingPatch = {
  version: number;
  deliveryDate: string;
  orderDeadline: string;
  pickupWindowStart: string;
  pickupWindowEnd: string;
  price: number;
  maxPortion: number;
  maxPortionsPerOrder: number;
  cookId: string;
  listingId: string;
};
