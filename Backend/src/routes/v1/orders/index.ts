import { Router, Response } from "express";
import {
  requireAuth,
  requireCompleteProfile,
  validateJwtToken,
} from "routes/middlewares";
import { ensureUserIsACook } from "routes/middlewares/ensureUserIsACook";
import { ensureUserIsACustomer } from "routes/middlewares/ensureUserIsACustomer";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  createOrder,
  getOrders,
  getOrder,
  cancelOrder,
  payOrder,
  markOrderPreparing,
} from "controllers/orders";
import { markOrderReady } from "controllers/delivery";
import {
  createOrderSchema,
  getOrdersSchema,
  orderIdSchema,
} from "./validations.orders";

const router = Router();

router.use(validateJwtToken, requireAuth, requireCompleteProfile);

router.post(
  "/",
  ensureUserIsACustomer,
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
  ensureUserIsACustomer,
  validateInput(getOrdersSchema, "query"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: customerId } = req;
    const { count } = req.query;
    const result = await getOrders(
      customerId,
      count ? Number(count) : undefined,
    );
    res.json(result);
  }),
);

router.get(
  "/:orderId",
  ensureUserIsACustomer,
  validateInput(orderIdSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: customerId } = req;
    const { orderId } = req.params;
    const result = await getOrder(customerId, orderId);
    res.json(result);
  }),
);

router.post(
  "/payment",
  ensureUserIsACustomer,
  validateInput(orderIdSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: customerId } = req;
    const { orderId } = req.body;
    await payOrder(customerId, orderId);
    res.sendStatus(200);
  }),
);

router.use(ensureUserIsACook);

router.patch(
  "/cancel/:orderId",
  validateInput(orderIdSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: cookId } = req;
    const { orderId } = req.params;
    const result = await cancelOrder(cookId, orderId);
    res.json(result);
  }),
);

router.post(
  "/prepare/:orderId",
  validateInput(orderIdSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: cookId } = req;
    const { orderId } = req.params;
    const result = await markOrderPreparing(cookId, orderId);
    res.json(result);
  }),
);

router.post(
  "/ready/:orderId",
  validateInput(orderIdSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: cookId } = req;
    const { orderId } = req.params;
    await markOrderReady(cookId, orderId);
    res.json({});
  }),
);

export default router;
