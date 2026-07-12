import { baseApi } from "../baseApi";
import { mockMeals } from "@/mock/meals";
import type { Meal } from "@/mock/types";

export const mealsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMeals: builder.query<Meal[], void>({
      query: () => ({ url: "/meals", method: "GET" }),
      extraOptions: { mock: () => mockMeals },
      providesTags: ["Meals"],
    }),
  }),
});

export const { useGetMealsQuery } = mealsApi;
