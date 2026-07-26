import type { Cook } from "@/mock/types";
import { baseApi } from "../baseApi";

export const mealsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMeals: builder.query<getMealsResponse, void>({
      query: () => ({ url: "/meals", method: "GET" }),
      providesTags: ["Meals"],
    }),
  }),
});

export type getMealsResponse = {
  id: string;
  cookId: string;
  cook: Cook;
  mealName: string;
  description: string;
  category: string;
  price: number;
  currency: string;
  quantityValue: number;
  quantityUnit: number;
  imageUrl: string;
  availableDate: Date;
  maxOrders: number;
  remainingOrders: number;
  orderDeadline: Date;
  deliveryOption: string;
  deliveryFee: number;
  nextAvailableDate: Date | null;
  pickupAddress: string | null;
  createdAt: Date;
  updatedAt: Date;
}[];

export const { useGetMealsQuery } = mealsApi;
