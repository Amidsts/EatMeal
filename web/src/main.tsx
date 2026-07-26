import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Provider } from "react-redux";
import { store } from "@/store";
import "./index.css";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { SignUp, SignIn, OTP, CompleteProfile, Home, CartPage } from "@/pages/index.ts";
import { Layout } from "@/components";
import "@/lib/config.ts";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Provider store={store}>
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<App />} />
            <Route path="/home" element={<Home />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/signin" element={<SignIn />} />
            <Route path="/otp" element={<OTP />} />
            <Route path="/complete-profile" element={<CompleteProfile />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
    </Provider>
  </StrictMode>,
);
