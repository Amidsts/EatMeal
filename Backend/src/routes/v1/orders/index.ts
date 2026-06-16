import { createOrderFromCart, getUserOrders, cancelOrder } from "controllers/orders";
import { Router, Response } from "express";
import { requireAuth, validateJwtToken } from "middlewares";
import { validateInput } from "middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import Joi from "joi";

const router = Router();

router.use(validateJwtToken(false), requireAuth);

const getUserOrdersSchema = Joi.object({
  count: Joi.number().integer().min(1).max(100).optional(),
});

const cancelOrderSchema = Joi.object({
  orderItemId: Joi.string().uuid().required(),
});

router.post(
  "/checkout",
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId } = req;
    const result = await createOrderFromCart(userId);
    res.status(201).json(result);
  }),
);

router.get(
  "/",
  validateInput(getUserOrdersSchema, "query"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId } = req;
    const { count } = req.query;
    const result = await getUserOrders(userId, count ? Number(count) : undefined);
    res.json(result);
  }),
);

router.patch(
  "/:orderItemId/cancel",
  validateInput(cancelOrderSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId } = req;
    const { orderItemId } = req.params;
    const result = await cancelOrder(userId, orderItemId);
    res.json(result);
  }),
);

export default router;
