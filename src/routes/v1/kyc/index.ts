import { Router, Response, NextFunction } from "express";
import {
  createAddress,
  getKycStatus,
  startIdentityVerification,
  updateKitchenPhotos,
} from "controllers";
import { UserRole } from "controllers/users/types_users";
import { ensureUserIsOnboarding, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { addressSchema } from "routes/v1/address/validation.address";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { identitySessionSchema, kitchenPhotosSchema } from "./validations.kyc";

const router = Router();

router.use(validateJwtToken);
const kycUser = ensureUserIsOnboarding(UserRole.COOK, UserRole.RIDER);

router.post(
  "/address",
  kycUser,
  validateInput(addressSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const address = await createAddress({ userId: req.userId, ...req.body });
    res.json(address);
  }),
);

router.post(
  "/identity",
  kycUser,
  validateInput(identitySessionSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { docType } = req.body;
    const verificationSession = await startIdentityVerification(
      req.userId,
      docType,
    );
    res.json(verificationSession);
  }),
);

router.patch(
  "/kitchen-photos",
  ensureUserIsOnboarding(UserRole.COOK),
  validateInput(kitchenPhotosSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await updateKitchenPhotos(req.userId, req.body.kitchenPhotoUrls));
  }),
);

router.get(
  "/status",
  kycUser,
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await getKycStatus(req.userId));
  }),
);

export default router;
