import { addFavouriteCook, removeFavouriteCook } from "controllers";
import { UserRole } from "controllers/users/types_users";
import { Router, Response, NextFunction } from "express";
import { validateJwtToken, ensureUserIs } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  addFavouriteCookSchema,
  removeFavouriteCookSchema,
} from "./validations.cook";

const router = Router();

// Favourite-cook routes are used by any signed-in user (customers), so they
// are registered before the COOK-only guard below.
router.get(
  "/add-favourite-cook/:cookId",
  validateJwtToken,
  validateInput(addFavouriteCookSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const userId = req.userId;
    const { cookId } = req.params;
    const result = await addFavouriteCook(userId, cookId);
    res.json(result);
  }),
);

router.get(
  "/remove-favourite-cook/:cookId",
  validateJwtToken,
  validateInput(removeFavouriteCookSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const userId = req.userId;
    const { cookId } = req.params;
    const result = await removeFavouriteCook(userId, cookId);
    res.json(result);
  }),
);

router.use(
  validateJwtToken,

  ensureUserIs(UserRole.COOK),
);

export default router;
