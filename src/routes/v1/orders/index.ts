import { Router, Response } from "express";
import { createQuote } from "controllers";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { ensureUserIs, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { createQuoteSchema } from "./validation.orders";

const router = Router();

router.post(
  "/quote",
  validateJwtToken,
  ensureUserIs([UserRole.CUSTOMER], [UserStatus.ACTIVE]),
  validateInput(createQuoteSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(
      await createQuote({
        customerId: req.userId,
        cookId: req.body.cookId,
        items: req.body.items,
      }),
    );
  }),
);

export default router;
