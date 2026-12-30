import { Currency } from "utils/types";

export type CartGroupItem = {
  id: string;
  listingId: string;
  dishName: string;
  portionDescription: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  orderDeadline: Date;
  maxPortionsPerOrder: number;
  remainingPortions: number;
  availableQuantity: number;
  isAvailable: boolean;
};

export type CartGroup = {
  cook: { id: string; kitchenName: string | null; photo: string | null };
  deliveryDate: Date;
  timezone: string;
  currency: Currency;
  subtotal: string;
  items: CartGroupItem[];
};

export type CartCursor = { deliveryDate: string; cookId: string };
