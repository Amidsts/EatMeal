export type QuoteItemInput = {
  listingId: string;
  quantity: number;
};

export type QuoteAddress = {
  id: string;
  latitude: number;
  longitude: number;
  country: string;
  state: string;
};

export type QuoteConfig = {
  deliveryBaseFee: number;
  deliveryPerKmFee: number;
  deliveryMinFee: number;
  deliveryMaxFee: number;
  maxRoadDistance: number;
  roadFactorBps: number;
  serviceFee: number;
};

export type QuoteItem = {
  listingId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
};

export type QuoteAmounts = {
  subtotal: string;
  deliveryFee: string;
  serviceFee: string;
  total: string;
};
