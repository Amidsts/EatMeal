import { configureStore } from "@reduxjs/toolkit";
import authReducer from "./authSlice";
import cartReducer from "./cartSlice";
import { baseApi } from "./api/baseApi";
import "./api"; // registers authApi/otpApi/userApi/mealsApi endpoints on baseApi via injectEndpoints
import { cartSyncMiddleware, initCartUnloadFlush } from "./cartMiddleware";

// This is the single source of truth for the whole app. Think of it as a global object that any component can read from or write to.
export const store = configureStore({
  reducer: {
    auth: authReducer,
    cart: cartReducer,
    [baseApi.reducerPath]: baseApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(baseApi.middleware, cartSyncMiddleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
export type AppStore = typeof store;

initCartUnloadFlush(store);
