import { getUserSessions } from "controllers";
import { getUser } from "controllers/auth/util_auth";
import { Router, Response, NextFunction } from "express";
import { validateJwtToken } from "routes/middlewares";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
// import {
//   getCookProfile,
//   getRiderProfile,
//   updateCookProfile,
//   updateRiderProfile,
//   updateUserProfile,
// } from "controllers";
// import { UserRole } from "controllers/users/types_users";
// import { ensureUserIsOnboarding } from "routes/middlewares";
// import { validateInput } from "routes/middlewares/validateInput";
// import {
//   cookProfileSchema,
//   riderProfileSchema,
//   updateUserProfileSchema,
// } from "./validation.users";

const router = Router();

router.use(validateJwtToken);

router.get(
  "/me",
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await getUser(req.userId));
  }),
);

router.get(
  "/me/sessions",
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await getUserSessions(req.userId));
  }),
);

// router.patch(
//   "/",
//   validateInput(updateUserProfileSchema),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const { firstName, lastName, phoneNumber } = req.body;
//     const user = await updateUserProfile(req.userId, {
//       firstName,
//       lastName,
//       phoneNumber,
//     });
//     res.json(user);
//   }),
// );

// router.get(
//   "/cook_profile",
//   ensureUserIsOnboarding(UserRole.COOK),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     res.json(await getCookProfile(req.userId));
//   }),
// );

// router.put(
//   "/cook_profile",
//   ensureUserIsOnboarding(UserRole.COOK),
//   validateInput(cookProfileSchema),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     res.json(await updateCookProfile(req.userId, req.body));
//   }),
// );

// router.get(
//   "/rider_profile",
//   ensureUserIsOnboarding(UserRole.RIDER),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     res.json(await getRiderProfile(req.userId));
//   }),
// );

// // router.put(
// //   "/rider_profile",
// //   ensureUserIsOnboarding(UserRole.RIDER),
// //   validateInput(riderProfileSchema),
// //   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
// //     res.json(await updateRiderProfile(req.userId, req.body));
// //   }),
// // );

export default router;
