// import { Router, Response, NextFunction } from "express";

// import { validateInput } from "routes/middlewares/validateInput";
// import { asyncWrapper } from "utils/helpers";
// import { addDeviceTokenSchema } from "./validation.deviceToken";
// import { createDeviceToken } from "controllers/deviceToken";
// import { IRequest } from "utils/types";
// import { validateJwtToken } from "routes/middlewares";

// const router = Router();

// router.use(validateJwtToken);

// router.post(
//   "/",
//   validateInput(addDeviceTokenSchema),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const userId = req.userId;
//     const { token, platform } = req.body;

//     const result = await createDeviceToken({
//       userId,
//       token,
//       platform,
//     });
//     res.json(result);
//   }),
// );

// export default router;
