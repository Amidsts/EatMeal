import { Router, Response } from "express";
import {
  requireAuth,
  requireCompleteProfile,
  validateJwtToken,
} from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  createWallet,
  getWallet,
  initiateWalletFunding,
} from "controllers/wallet";
import { fundWalletSchema } from "./validations.wallet";

const router = Router();

router.use(validateJwtToken, requireAuth, requireCompleteProfile);

router.get(
  "/retrieve",
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId } = req;
    const result = await getWallet(userId);
    res.json(result);
  }),
);

router.post(
  "/",
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId } = req;
    const result = await createWallet(userId);
    res.status(201).json(result);
  }),
);

router.post(
  "/fund",
  validateInput(fundWalletSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId } = req;
    const { amount, paymentMethod } = req.body;
    const idempotencyKey = req.headers["idempotency-key"] as string | undefined;

    const result = await initiateWalletFunding({
      userId,
      amount,
      paymentMethod,
      idempotencyKey,
    });
    res.status(201).json(result);
  }),
);

export default router;
