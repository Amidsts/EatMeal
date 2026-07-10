import type { FetchBaseQueryError } from "@reduxjs/toolkit/query/react";
import { baseApi } from "../baseApi";
import { useMockData } from "@/lib/config";
import { mockMeals } from "@/mock/meals";
import type { Meal } from "@/mock/types";

export const mealsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMeals: builder.query<Meal[], void>({
      queryFn: async (_arg, _queryApi, _extraOptions, baseQuery) => {
        if (useMockData) return { data: mockMeals };
        const result = await baseQuery({ url: "/meals", method: "GET" });
        return result.error
          ? { error: result.error as FetchBaseQueryError }
          : { data: result.data as Meal[] };
      },
      providesTags: ["Meals"],
    }),
  }),
});

export const { useGetMealsQuery } = mealsApi;
