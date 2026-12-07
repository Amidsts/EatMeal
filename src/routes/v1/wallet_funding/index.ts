// import { UserRole } from "controllers/users/types_users";
// import { Router, Response } from "express";
// import { validateJwtToken, validateInput, ensureUserIs } from "routes/middlewares";
// import { asyncWrapper } from "utils/helpers";
// import { IRequest } from "utils/types";
// import { initiateWalletFunding } from "controllers/walletFunding";
// import {
//   refundUnmatchedWalletFunding,
//   resolveUnmatchedWalletFunding,
// } from "controllers/walletFunding/resolveUnmatchedWalletFunding";
// import {
//   fundWalletSchema,
//   refundWalletFundingSchema,
//   resolveWalletFundingSchema,
//   walletFundingIdParamSchema,
// } from "./validations.wallet";

// const router = Router();

// router.use(validateJwtToken);

// router.post(
//   "/initiate",
//   ensureUserIs(UserRole.CUSTOMER),
//   validateInput(fundWalletSchema),
//   asyncWrapper(async (req: IRequest, res: Response) => {
//     const { userId } = req;
//     const { amount, paymentMethod } = req.body;
//     const idempotencyKey = req.headers["idempotency-key"] as string | undefined;

//     const result = await initiateWalletFunding({
//       userId,
//       amount,
//       paymentMethod,
//     });
//     res.status(201).json(result);
//   }),
// );

// // ops: parked (AWAITING_APPROVAL) wallet fundings, whitelist-guarded in the controller
// router.post(
//   "/fundings/:walletFundingId/resolve",
//   validateInput(walletFundingIdParamSchema, "params"),
//   validateInput(resolveWalletFundingSchema),
//   asyncWrapper(async (req: IRequest, res: Response) => {
//     const { userId: adminId } = req;
//     const { walletFundingId } = req.params;
//     const { userId } = req.body;
//     const result = await resolveUnmatchedWalletFunding({
//       adminId,
//       walletFundingId,
//       userId,
//     });
//     res.json(result);
//   }),
// );

// router.post(
//   "/fundings/:walletFundingId/refund",
//   validateInput(walletFundingIdParamSchema, "params"),
//   validateInput(refundWalletFundingSchema),
//   asyncWrapper(async (req: IRequest, res: Response) => {
//     const { userId: adminId } = req;
//     const { walletFundingId } = req.params;
//     const { recipientCode } = req.body;
//     const result = await refundUnmatchedWalletFunding({
//       adminId,
//       walletFundingId,
//       recipientCode,
//     });
//     res.json(result);
//   }),
// );

// export default router;
