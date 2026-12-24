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
// import deviceTokenRoutes from "./deviceToken";
// import cartRoutes from "./carts";
// import reviewsRoutes from "./reviews";
// import mealsRoutes from "./meals";
// import paystackRoutes from "./paystack";
// import walletRoutes from "./wallet_funding";
// import cookRoutes from "./cook";
// import nubanRoutes from "./nuban";
// import bankAccountRoutes from "./bankAccounts";
// import adminRoutes from "./admin";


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
// router.use("/device-token", deviceTokenRoutes);
// router.use("/cart", cartRoutes);
// router.use("/reviews", reviewsRoutes);
// router.use("/meals", mealsRoutes);
// router.use("/webhook/paystack", paystackRoutes);
// router.use("/wallet", walletRoutes);
// router.use("/cook", cookRoutes);
// router.use("/nuban", nubanRoutes);
// router.use("/bank-accounts", bankAccountRoutes);
// router.use("/admin", adminRoutes);


export { router as v1Routes };
