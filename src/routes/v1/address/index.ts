import { Router, Response, NextFunction } from "express";
import { createDeliveryAddress } from "controllers";
import { UserRole } from "controllers/users/types_users";
import { AddressEntity } from "models/address/address.entity";
import { ensureUserIs, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { addressSchema } from "./validation.address";

// customer delivery addresses; cook/rider addresses go through PUT /v1/kyc/address
const router = Router();

router.use(validateJwtToken);

router.get(
  "/",
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const addresses = await AddressEntity.find({
      where: { userId: req.userId },
      order: { createdAt: "DESC" },
    });
    res.json(addresses);
  }),
);

router.post(
  "/customer",
  ensureUserIs([UserRole.CUSTOMER]),
  validateInput(addressSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const address = await createDeliveryAddress({
      userId: req.userId,
      ...req.body,
    });
    res.status(201).json(address);
  }),
);

// TODO: PATCH /address/:addressId
export default router;
