import { DietaryTag } from "models/dishes/dishes.types";

export type DiscoverListingsInput = {
  customerId: string;
  date?: string;
  cursor?: string;
  limit: number;
};

export type PublicListing = {
  id: string;
  dishId: string;
  deliveryDate: Date;
  orderDeadline: Date;
  pickupWindowStart: Date;
  pickupWindowEnd: Date;
  price: string;
  currency: string;
  maxPortionsPerOrder: number;
  remainingPortions: number;
  status: string;
  timezone: string;
  dish: {
    name: string;
    description: string;
    portionDescription: string;
    dietaryTags: DietaryTag[];
    allergens: string[];
  };
  pickup: { city: string; state: string };
  cook: { id: string; kitchenName: string | null; photo: string | null };
};
