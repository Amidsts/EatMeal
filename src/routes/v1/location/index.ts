// import {
//   getCooks,
//   getLocation,
// } from "controllers/locations";
// import { NextFunction, Router, Request, Response } from "express";
// import { validateInput } from "routes/middlewares/validateInput";
// import { asyncWrapper } from "utils/helpers";
// import {
//   getCooksByLocationSchema,
//   getLocationSchema,
// } from "./validation.location";
// import { IRequest } from "utils/types";
// import { validateJwtToken } from "routes/middlewares";

// const router = Router();

// router.get(
//   "/",
//   validateInput(getLocationSchema, "query"),
//   asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
//     const { lat, lng } = req.query;
//     const result = await getLocation(Number(lat), Number(lng));
//     res.json(result);
//   }),
// );

// router.use(validateJwtToken);

// router.post(
//   "/cooks",
//   validateInput(getCooksByLocationSchema, "body"),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const userId = req.userId;
//     const { lat, lng, count } = req.body;

//     const result = await getCooks({ userId, lat, lng, count });
//     res.json(result);
//   }),
// );

// export default router;
