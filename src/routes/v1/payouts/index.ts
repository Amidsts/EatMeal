import { Router, Response } from "express";
import {
  createPayoutQuote,
  requestPayout,
} from "controllers/payout/requestPayout";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { ensureUserIs, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  createPayoutQuoteSchema,
  requestPayoutSchema,
} from "./validations.payouts";

const router = Router();

router.use(
  validateJwtToken,
  ensureUserIs([UserRole.COOK, UserRole.RIDER], [UserStatus.ACTIVE]),
);

router.post(
  "/quote",
  validateInput(createPayoutQuoteSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.status(201).json(
      await createPayoutQuote({
        userId: req.userId,
        amount: String(req.body.amount),
        linkedAccountId: req.body.linkedAccountId,
      }),
    );
  }),
);

router.post(
  "/",
  validateInput(requestPayoutSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.status(201).json(
      await requestPayout({
        userId: req.userId,
        transferQuoteId: req.body.transferQuoteId,
        linkedAccountId: req.body.linkedAccountId,
      }),
    );
  }),
);

export default router;
