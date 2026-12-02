// import { UserRole } from "controllers/users/types_users";
// import {
//   addMeal,
//   getMeal,
//   getMeals,
//   getMealsByCook,
// } from "controllers/meal";
// import { Router, Response, NextFunction } from "express";
// import { validateJwtToken, ensureUserIs } from "routes/middlewares";
// import { validateInput } from "routes/middlewares/validateInput";
// import { asyncWrapper } from "utils/helpers";
// import { IRequest } from "utils/types";
// import {
//   addAMealByCookIdSchema,
//   eatMealSchema,
//   getMealsByCookIdSchema,
//   getMealsSchema,
// } from "./validations.meals";

// const router = Router();

// router.use(validateJwtToken);

// router.get(
//   "/:mealId",
//   validateInput(eatMealSchema, "params"),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const { userId } = req;
//     const { mealId } = req.params;
//     const result = await getMeal(mealId as string, userId);
//     res.json(result);
//   }),
// );

// router.get(
//   "/cook",
//   validateInput(getMealsByCookIdSchema, "query"),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const { userId } = req;
//     const { cookId, limit, page } = req.query;

//     const result = await getMealsByCook({
//       userId,
//       cookId: String(cookId),
//       limit: Number(limit),
//       page: Number(page),
//     });
//     res.json(result);
//   }),
// );

// router.get(
//   "/",
//   validateInput(getMealsSchema, "query"),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const { limit, page } = req.query;

//     const result = await getMeals({
//       limit: Number(limit),
//       page: Number(page),
//     });
//     res.json(result);
//   }),
// );

// router.use(ensureUserIs(UserRole.COOK));
// router.post(
//   "/add",
//   validateInput(addAMealByCookIdSchema),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const { userId } = req;

//     const result = await addMeal({ ...req.body, cookId: userId });
//     res.json(result);
//   }),
// );

// export default router;
