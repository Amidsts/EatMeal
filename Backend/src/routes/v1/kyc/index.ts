import { Router, Response, NextFunction } from "express";
import {
  getCurrentKycSubmission,
  getKycRequirements,
  listKycSubmissions,
  setKycGovernmentDocument,
  setKycKitchenPhotos,
  setKycPickupAddress,
  setKycPlateNumber,
  setKycSelfie,
  setKycVehicleType,
} from "controllers";
import { UserRole } from "controllers/users/types_users";
import { ensureUserIsOnboarding, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  governmentDocumentSchema,
  kitchenPhotoSchema,
  pickupAddressSchema,
  plateNumberSchema,
  selfieSchema,
  vehicleTypeSchema,
} from "./validation.kyc";

const router = Router();

router.use(validateJwtToken, ensureUserIsOnboarding(UserRole.COOK, UserRole.RIDER));

router.get(
  "/requirements",
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await getKycRequirements(req.userId));
  }),
);

router.get(
  "/submissions",
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json({ submissions: await listKycSubmissions(req.userId) });
  }),
);

router.get(
  "/submissions/current",
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await getCurrentKycSubmission(req.userId));
  }),
);

router.put(
  "/government-document",
  validateInput(governmentDocumentSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { governmentIdType, governmentIdNumber } = req.body;
    res.json(
      await setKycGovernmentDocument(req.userId, {
        governmentIdType,
        governmentIdNumber,
      }),
    );
  }),
);

router.put(
  "/selfie",
  validateInput(selfieSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await setKycSelfie(req.userId, req.body.mediaId));
  }),
);

router.put(
  "/kitchen-photo",
  ensureUserIsOnboarding(UserRole.COOK),
  validateInput(kitchenPhotoSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await setKycKitchenPhotos(req.userId, req.body.mediaIds));
  }),
);

router.put(
  "/pickup-address",
  ensureUserIsOnboarding(UserRole.COOK),
  validateInput(pickupAddressSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await setKycPickupAddress(req.userId, req.body.pickupAddress));
  }),
);

router.put(
  "/vehicle-type",
  ensureUserIsOnboarding(UserRole.RIDER),
  validateInput(vehicleTypeSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await setKycVehicleType(req.userId, req.body.vehicleType));
  }),
);

router.put(
  "/plate-number",
  ensureUserIsOnboarding(UserRole.RIDER),
  validateInput(plateNumberSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await setKycPlateNumber(req.userId, req.body.plateNumber));
  }),
);

export default router;
