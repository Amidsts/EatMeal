import { NextFunction, Router, Response } from "express";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";

import { IRequest } from "utils/types";
import { requireAuth, validateJwtToken } from "routes/middlewares";
import { ensureUserIsACustomer } from "routes/middlewares/ensureUserIsACustomer";
import { getCartItem, getCartItems, updateCartItems } from "controllers/carts";
import { updateCartSchema, getMealFromCartSchema } from "./validations.cart";

const router = Router();
router.use(validateJwtToken, requireAuth, ensureUserIsACustomer);

router.patch(
  "/update",
  validateInput(updateCartSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { userId: customerId } = req;
    const { items } = req.body;
    const response = await updateCartItems({ customerId, items });
    res.status(200).json({ response });
  }),
);

router.get(
  "/",
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { userId: customerId } = req;
    const result = await getCartItems(customerId);
    res.json(result);
  }),
);

router.get(
  "/meal/:mealId",
  validateInput(getMealFromCartSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { userId: customerId } = req;
    const { mealId } = req.params;
    const result = await getCartItem(customerId, mealId);
    res.json(result);
  }),
);

export default router;
