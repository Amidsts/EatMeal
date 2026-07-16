import { NextFunction, Router, Request, Response } from "express";
import { validateInput } from "middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";

import { IRequest } from "utils/types";
import { requireAuth, validateJwtToken } from "middlewares";
import { getCartItem, getCartItems, updateCart } from "controllers/carts";
import { updateCartSchema, getMealFromCartSchema } from "./validations.cart";

const router = Router();
router.use(validateJwtToken, requireAuth);

router.patch(
  "/update",
  validateInput(updateCartSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { userId: customerId } = req;
    const { mealId, quantity } = req.body;
    const result = await updateCart({ customerId, mealId, quantity });
    res.json(result);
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
  validateInput(getMealFromCartSchema, 'params'),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { userId: customerId } = req;
    const { mealId } = req.params
    const result = await getCartItem(customerId, mealId);
    res.json(result);
  }),
);

export default router;
