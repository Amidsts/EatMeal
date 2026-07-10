import { configureStore } from "@reduxjs/toolkit";
import authReducer from "./authSlice";
import { baseApi } from "./api/baseApi";
import "./api"; // registers authApi/otpApi/userApi/mealsApi endpoints on baseApi via injectEndpoints

// This is the single source of truth for the whole app. Think of it as a global object that any component can read from or write to.
export const store = configureStore({
  reducer: {
    auth: authReducer,
    [baseApi.reducerPath]: baseApi.reducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware().concat(baseApi.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
