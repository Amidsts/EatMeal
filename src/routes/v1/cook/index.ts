// import { updateKitchen } from "controllers";
// import { UserRole } from "controllers/users/types_users";
// import { Router, Response, NextFunction } from "express";
// import { validateJwtToken, ensureUserIs, ensureUserIsOnboarding } from "routes/middlewares";
// import { validateInput } from "routes/middlewares/validateInput";
// import { asyncWrapper } from "utils/helpers";
// import { IRequest } from "utils/types";
// import {
//   kitchenSchema,
// } from "./validations.cook";

// const router = Router();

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
