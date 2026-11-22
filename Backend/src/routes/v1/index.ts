import { Router } from "express";
import authRoutes from "./auth";
import otpRoutes from "./otp";
import locationRoutes from "./location";
import deviceTokenRoutes from "./deviceToken";
import userRoutes from "./users";
import cartRoutes from "./carts";
import reviewsRoutes from "./reviews";
import mealsRoutes from "./meals";
import ordersRoutes from "./orders";
import paystackRoutes from "./paystack";
import walletRoutes from "./wallet_funding";
import featureFlagRoutes from "./featureFlag";
import cookRoutes from "./cook";
import riderRoutes from "./rider";
import nubanRoutes from "./nuban";

const router = Router();

router.use("/auth", authRoutes);
router.use("/otp", otpRoutes);
router.use("/locations", locationRoutes);
router.use("/device-token", deviceTokenRoutes);
router.use("/users", userRoutes);
router.use("/cart", cartRoutes);
router.use("/reviews", reviewsRoutes);
router.use("/meals", mealsRoutes);
router.use("/orders", ordersRoutes);
router.use("/webhook/paystack", paystackRoutes);
router.use("/wallet", walletRoutes);
router.use("/feature-flags", featureFlagRoutes);
router.use("/cook", cookRoutes);
router.use("/rider", riderRoutes);
router.use("/nuban", nubanRoutes);

export { router as v1Routes };
