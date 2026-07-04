import { configureStore } from "@reduxjs/toolkit";
import authReducer from "./authSlice";

// This is the single source of truth for the whole app. Think of it as a global object that any component can read from or write to.
export const store = configureStore({
  reducer: {
    auth: authReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
