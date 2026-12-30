export type CheckoutQuoteItemInput = {
  listingId: string;
  quantity: number;
};

export type CheckoutQuoteAddress = {
  id: string;
  latitude: number;
  longitude: number;
  country: string;
  state: string;
};

export type CheckoutQuoteConfig = {
  deliveryBaseFee: number;
  deliveryPerKmFee: number;
  deliveryMinFee: number;
  deliveryMaxFee: number;
  maxRoadDistance: number;
  roadFactorBps: number;
  serviceFee: number;
};

export type CheckoutQuoteItem = {
  listingId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
};

export type CheckoutQuoteAmounts = {
  subtotal: string;
  deliveryFee: string;
  serviceFee: string;
  total: string;
};
