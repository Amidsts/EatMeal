import { Router, Response } from "express";
import { getCookDish, listCookDishes, updateDish } from "controllers";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { DishEntity } from "models/dishes/dishes.entity";
import { ensureUserIs, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { toMoney } from "utils/money";
import { IRequest } from "utils/types";
import {
  createDishSchema,
  dishIdParamSchema,
  listDishesSchema,
  updateDishSchema,
} from "./validation.dishes";

const router = Router();

router.use(
  validateJwtToken,
  ensureUserIs([UserRole.COOK], [UserStatus.ACTIVE]),
);

router.post(
  "/",
  validateInput(createDishSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const dish = await DishEntity.save({
      ...req.body,
      cookId: req.userId,
      defaultPrice: toMoney(req.body.defaultPrice),
    });
    res.status(201).json(dish);
  }),
);

router.get(
  "/:dishId",
  validateInput(dishIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(await getCookDish(req.userId, req.params.dishId));
  }),
);

router.get(
  "/",
  validateInput(listDishesSchema, "query"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { cursor, limit } = req.query as unknown as { cursor?: string; limit: number };
    res.json(await listCookDishes({ cookId: req.userId, cursor, limit }));
  }),
);

router.patch(
  "/:dishId",
  validateInput(dishIdParamSchema, "params"),
  validateInput(updateDishSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(await updateDish(req.userId, req.params.dishId, req.body));
  }),
);

export default router;
