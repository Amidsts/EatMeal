import { Router, Response } from "express";
import {
  requireAuth,
  requireCompleteProfile,
  validateJwtToken,
  ensureUserIsACustomer,
} from "routes/middlewares";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { claimNuban } from "controllers/nuban";

const router = Router();

router.use(validateJwtToken, requireAuth, requireCompleteProfile);

router.post(
  "/claim",
  ensureUserIsACustomer,
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId } = req;
    const result = await claimNuban(userId);
    res.status(201).json(result);
  }),
);

export default router;
