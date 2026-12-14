import { Router } from "express";
import authRoutes from "./auth";
import kycRoutes from "./kyc";
import diditWebhookRoutes from "./didit";
import addressRoutes from "./address";
// import locationRoutes from "./location";
// import deviceTokenRoutes from "./deviceToken";
// import userRoutes from "./users";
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
// router.use("/locations", locationRoutes);
// router.use("/device-token", deviceTokenRoutes);
// router.use("/users", userRoutes);
router.use("/address", addressRoutes);
// router.use("/cart", cartRoutes);
// router.use("/reviews", reviewsRoutes);
// router.use("/meals", mealsRoutes);
// router.use("/orders", ordersRoutes);
// router.use("/webhook/paystack", paystackRoutes);
router.use("/webhook/didit", diditWebhookRoutes);
// router.use("/wallet", walletRoutes);
// router.use("/cook", cookRoutes);
// router.use("/rider", riderRoutes);
// router.use("/nuban", nubanRoutes);
// router.use("/bank-accounts", bankAccountRoutes);
// router.use("/admin", adminRoutes);
router.use("/kyc", kycRoutes);

export { router as v1Routes };
