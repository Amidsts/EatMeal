import {
  addFavouriteCook,
  getUserProfile,
  removeFavouriteCook,
  updateUserProfile,
} from "controllers";
import { Router, Response, NextFunction } from "express";
import { validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  addFavouriteCookSchema,
  removeFavouriteCookSchema,
  updateUserProfileSchema,
} from "./validation.users";

const router = Router();

router.use(validateJwtToken);

router.get(
  "/me",
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const result = await getUserProfile(req.userId);
    res.json(result);
  }),
);

router.patch(
  "/me",
  validateInput(updateUserProfileSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { firstName, lastName, phone, profileImageUrl } = req.body;
    const result = await updateUserProfile(req.userId, {
      firstName,
      lastName,
      phone,
      profileImageUrl,
    });
    res.json(result);
  }),
);

router.get(
  "/add-favourite-cook/:cookId",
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
  validateInput(removeFavouriteCookSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const userId = req.userId;
    const { cookId } = req.params;
    const result = await removeFavouriteCook(userId, cookId);
    res.json(result);
  }),
);

export default router;
