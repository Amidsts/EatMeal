import { baseApi } from "../baseApi";

export const cartApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getCartItems: builder.query<ServerCartItem[], void>({
      query: () => ({ url: "/cart", method: "GET" }),
      // the backend returns `[]` (not an array of cart items) when the cart is empty/missing
      transformResponse: (response: ServerCartItem[] | Record<string, never>) =>
        Array.isArray(response) ? response : [],
      providesTags: ["Cart"],
    }),
    getCartItem: builder.query<ServerCartItem | undefined, string>({
      query: (mealId) => ({ url: `/cart/meal/${mealId}`, method: "GET" }),
      providesTags: ["Cart"],
    }),
    updateCartItem: builder.mutation<
      unknown,
      { mealId: string; quantity: number }
    >({
      query: (body) => ({ url: "/cart/update", method: "PATCH", body }),
      invalidatesTags: ["Cart"],
    }),
  }),
});

export const {
  useGetCartItemsQuery,
  useGetCartItemQuery,
  useUpdateCartItemMutation,
} = cartApi;

export type ServerCartItem = {
  id: string;
  cartId: string;
  mealId: string;
  cookId: string;
  quantity: number;
  unitPrice: number;
  availableDate: string;
  meal: {
    id: string;
    mealName: string;
    imageUrl: string;
    price: number;
    category: string;
  };
};
