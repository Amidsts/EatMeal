import { Router, Response } from "express";
import { getCartItems, removeCartItem, addCartItem } from "controllers";
import { UserRole } from "controllers/users/types_users";
import { ensureUserIs, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  cartItemIdParamSchema,
  getCartItemsSchema,
  addCartItemSchema,
} from "./validations.cart";

const router = Router();

router.use(validateJwtToken, ensureUserIs([UserRole.CUSTOMER]));

router.put(
  "/items",
  validateInput(addCartItemSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { listingId, quantity } = req.body;
    const item = await addCartItem({
      customerId: req.userId,
      listingId,
      quantity,
    });
    if (!item) return res.sendStatus(204);
    res.json(item);
  }),
);

router.get(
  "/items",
  validateInput(getCartItemsSchema, "query"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { cursor, limit } = req.query as unknown as {
      cursor?: string;
      limit: number;
    };
    res.json(await getCartItems({ customerId: req.userId, cursor, limit }));
  }),
);

router.delete(
  "/items/:cartItemId",
  validateInput(cartItemIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    await removeCartItem(req.userId, req.params.cartItemId);
    res.sendStatus(204);
  }),
);

export default router;
