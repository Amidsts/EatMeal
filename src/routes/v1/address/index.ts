// import { Router, Response, NextFunction } from "express";
// import { RouteError } from "configs/errors";
// import { createAddress } from "controllers";
// import { AddressEntity } from "models/address/address.entity";
// import { validateJwtToken } from "routes/middlewares";
// import { validateInput } from "routes/middlewares/validateInput";
// import { errors } from "utils/errors";
// import { asyncWrapper } from "utils/helpers";
// import { IRequest } from "utils/types";
// import { addressSchema } from "./validation.address";

// const router = Router();

// router.use(validateJwtToken);

// router.get(
//   "/",
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const address = await AddressEntity.findOneBy({ userId: req.userId });
//     if (!address) throw new RouteError(errors.ADDRESS_NOT_FOUND, 404);
//     res.json(address);
//   }),
// );

// router.put(
//   "/",
//   validateInput(addressSchema),
//   asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
//     const address = await createAddress({ userId: req.userId, ...req.body });
//     res.json(address);
//   }),
// );

// export default router;
