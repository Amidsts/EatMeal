import { Router } from "express";
import authRoutes from "./auth";
import kycRoutes from "./kyc";
import diditWebhookRoutes from "./didit";
import addressRoutes from "./address";
import userRoutes from "./users";
import locationRoutes from "./location";
import dishRoutes from "./dishes";
import listingRoutes from "./listings";
// import deviceTokenRoutes from "./deviceToken";
// import cartRoutes from "./carts";
// import reviewsRoutes from "./reviews";
// import mealsRoutes from "./meals";
// import ordersRoutes from "./orders";
// import paystackRoutes from "./paystack";
// import walletRoutes from "./wallet_funding";
// import cookRoutes from "./cook";
// import riderRoutes from "./rider";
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
router.use("/cook/dishes", dishRoutes);
router.use("/cook/listings", listingRoutes);
// router.use("/device-token", deviceTokenRoutes);
// router.use("/cart", cartRoutes);
// router.use("/reviews", reviewsRoutes);
// router.use("/meals", mealsRoutes);
// router.use("/orders", ordersRoutes);
// router.use("/webhook/paystack", paystackRoutes);
// router.use("/wallet", walletRoutes);
// router.use("/cook", cookRoutes);
// router.use("/rider", riderRoutes);
// router.use("/nuban", nubanRoutes);
// router.use("/bank-accounts", bankAccountRoutes);
// router.use("/admin", adminRoutes);


export { router as v1Routes };
