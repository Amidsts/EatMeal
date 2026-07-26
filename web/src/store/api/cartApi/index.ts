import { baseApi } from "../baseApi";
import type { MealType } from "@/mock/types";

export const cartApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getCartItems: builder.query<CartItemsQueryResponse, void>({
      query: () => ({ url: "/cart", method: "GET" }),
      // the backend returns `{}` (not { items, total }) when the cart is missing entirely
      transformResponse: (
        response: CartItemsQueryResponse | Record<string, never>,
      ) =>
        Array.isArray((response as CartItemsQueryResponse)?.items)
          ? (response as CartItemsQueryResponse)
          : { items: [], total: 0 },
      providesTags: ["Cart"],
    }),
    getCartItem: builder.query<CartItemsResponse | undefined, string>({
      query: (mealId) => ({ url: `/cart/meal/${mealId}`, method: "GET" }),
      providesTags: ["Cart"],
    }),
    updateCartItems: builder.mutation<
      unknown,
      { items: { mealId: string; quantity: number }[] }
    >({
      query: (body) => ({ url: "/cart/update", method: "PATCH", body }),
      invalidatesTags: ["Cart"],
    }),
  }),
});

export const {
  useGetCartItemsQuery,
  useGetCartItemQuery,
  useUpdateCartItemsMutation,
} = cartApi;

export type CartItemsResponse = {
  id: string;
  cartId: string;
  mealId: string;
  cookId: string;
  quantity: number;
  unitPrice: number;
  availableDate: string;
  meal: MealType;
  dirty?: boolean;
};

export type CartItemsQueryResponse = {
  items: CartItemsResponse[];
  total: number;
};
