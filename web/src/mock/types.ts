export type QuantityUnit = "litre" | "pieces" | "packs";
export type DeliveryOption = "pickup" | "delivery" | "both";
export type Currency = "NGN";

export type Cook = {
  id: string;
  fullName: string;
  bio: string;
  profileImageUrl: string;
  rating: number;
  totalReviews: number;
};

export type MealType = {
  id: string;
  cookId: string;
  cook: Cook;
  mealName: string;
  description: string;
  category: string;
  price: number;
  currency: Currency;
  quantityValue: number;
  quantityUnit: QuantityUnit;
  imageUrl: string;
  availableDate: string;
  maxOrders: number;
  remainingOrders: number;
  orderDeadline: string;
  deliveryOption: DeliveryOption;
  deliveryFee: number;
  nextAvailableDate: string | null;
  pickupAddress: string | null;
  createdAt: string;
  updatedAt: string;
};