// import { addFavouriteCook, removeFavouriteCook, updateKitchen } from "controllers";
// import { UserRole } from "controllers/users/types_users";
// import { Router, Response, NextFunction } from "express";
// import { validateJwtToken, ensureUserIs, ensureUserIsOnboarding } from "routes/middlewares";
// import { validateInput } from "routes/middlewares/validateInput";
// import { asyncWrapper } from "utils/helpers";
// import { IRequest } from "utils/types";
// import {
//   addFavouriteCookSchema,
//   kitchenSchema,
//   removeFavouriteCookSchema,
// } from "./validations.cook";

// const router = Router();

// // Favourite-cook routes are used by any signed-in user (customers), so they
// // are registered before the COOK-only guard below.
// router.get(
//   "/add-favourite-cook/:cookId",
//   validateJwtToken,
//   validateInput(addFavouriteCookSchema, "params"),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const userId = req.userId;
//     const { cookId } = req.params;
//     const result = await addFavouriteCook(userId, cookId);
//     res.json(result);
//   }),
// );

// router.get(
//   "/remove-favourite-cook/:cookId",
//   validateJwtToken,
//   validateInput(removeFavouriteCookSchema, "params"),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const userId = req.userId;
//     const { cookId } = req.params;
//     const result = await removeFavouriteCook(userId, cookId);
//     res.json(result);
//   }),
// );

// // kitchen name + photos: cooks set these during onboarding too, so this is
// // registered before the ACTIVE-only guard below
// router.put(
//   "/kitchen",
//   validateJwtToken,
//   ensureUserIsOnboarding(UserRole.COOK),
//   validateInput(kitchenSchema),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     res.json(await updateKitchen(req.userId, req.body));
//   }),
// );

// router.use(
//   validateJwtToken,

//   ensureUserIs(UserRole.COOK),
// );

// export default router;
