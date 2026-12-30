import { Router, Response } from "express";
import { createCheckoutQuote } from "controllers";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { ensureUserIs, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { createCheckoutQuoteSchema } from "./validation.orders";

const router = Router();

router.post(
  "/checkout/quote",
  validateJwtToken,
  ensureUserIs([UserRole.CUSTOMER], [UserStatus.ACTIVE]),
  validateInput(createCheckoutQuoteSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(
      await createCheckoutQuote({
        customerId: req.userId,
        cookId: req.body.cookId,
        cartItemIds: req.body.cartItemIds,
      }),
    );
  }),
);

export default router;
