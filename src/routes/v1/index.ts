import { Router } from "express";
import authRoutes from "./auth";
import kycRoutes from "./kyc";
import diditWebhookRoutes from "./didit";
import addressRoutes from "./address";
import userRoutes from "./users";
import locationRoutes from "./location";
import dishRoutes from "./dishes";
import listingRoutes from "./listings";
import orderRoutes from "./orders";
import payoutRoutes from "./payouts";
import bankAccountRoutes from "./bankAccounts";
import paystackRoutes from "./paystack";
import nubanRoutes from "./nuban";
// import deviceTokenRoutes from "./deviceToken";
// import cartRoutes from "./carts";
// import cookRoutes from "./cook";

const router = Router();

router.use("/auth", authRoutes);
router.use("/address", addressRoutes);
router.use("/webhook/didit", diditWebhookRoutes);
router.use("/kyc", kycRoutes);
router.use("/users", userRoutes);
router.use(locationRoutes);
router.use("/dishes", dishRoutes);
router.use("/listings", listingRoutes);
router.use("/orders", orderRoutes);
router.use("/payouts", payoutRoutes);
router.use("/bank_accounts", bankAccountRoutes);
router.use("/webhook/paystack", paystackRoutes);
router.use("/nuban", nubanRoutes);
// router.use("/device-token", deviceTokenRoutes);
// router.use("/cart", cartRoutes);
// router.use("/cook", cookRoutes);

export { router as v1Routes };
