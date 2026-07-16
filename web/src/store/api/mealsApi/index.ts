import { baseApi } from "../baseApi";
import type { Meal } from "@/mock/types";

export const mealsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMeals: builder.query<Meal[], void>({
      query: () => ({ url: "/meals", method: "GET" }),
      providesTags: ["Meals"],
    }),
  }),
});

export const { useGetMealsQuery } = mealsApi;
