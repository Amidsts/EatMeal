import { Router, Response } from "express";
import { requireAuth, validateJwtToken } from "middlewares";
import { validateInput } from "middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  createOrder,
  getUserOrders,
  getOrder,
  cancelOrder,
  payOrder,
} from "controllers/orders";
import {
  createOrderSchema,
  getUserOrdersSchema,
  orderIdParamSchema,
  payOrderSchema,
} from "./validations.orders";

const router = Router();

router.use(validateJwtToken, requireAuth);

router.post(
  "/",
  validateInput(createOrderSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: customerId } = req;
    const { cartId, cookId, deliveryOption, deliveryAddress } = req.body;
    const result = await createOrder({
      customerId,
      cartId,
      cookId,
      deliveryOption,
      deliveryAddress,
    });
    res.status(201).json(result);
  }),
);

router.get(
  "/",
  validateInput(getUserOrdersSchema, "query"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: customerId } = req;
    const { count } = req.query;
    const result = await getUserOrders(
      customerId,
      count ? Number(count) : undefined,
    );
    res.json(result);
  }),
);

router.get(
  "/:orderId",
  validateInput(orderIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: customerId } = req;
    const { orderId } = req.params;
    const result = await getOrder(customerId, orderId);
    res.json(result);
  }),
);

router.patch(
  "/:orderId/cancel",
  validateInput(orderIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: customerId } = req;
    const { orderId } = req.params;
    const result = await cancelOrder(customerId, orderId);
    res.json(result);
  }),
);

router.post(
  "/payment",
  validateInput(payOrderSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: customerId } = req;
    const { orderId } = req.body;
    await payOrder(customerId, orderId);
    res.sendStatus(200);
  }),
);

export default router;
