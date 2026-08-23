import { Router, Response } from "express";
import { requireAuth, requireCompleteProfile, validateJwtToken } from "middlewares";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { createWallet, getWallet } from "controllers/wallet";

const router = Router();

router.use(validateJwtToken, requireAuth);

router.post(
  "/",
  requireCompleteProfile,
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId } = req;
    const result = await createWallet(userId);
    res.status(201).json(result);
  }),
);

router.get(
  "/retrieve",
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId } = req;
    const result = await getWallet(userId);
    res.json(result);
  }),
);

export default router;
