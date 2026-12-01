import {
  createAddress,
  deleteAddress,
  getAddress,
  getCookProfile,
  getRiderProfile,
  getUserProfile,
  listAddresses,
  requestEmailChange,
  setDefaultAddress,
  updateAddress,
  updateCookProfile,
  updateRiderProfile,
  updateUserProfile,
  verifyEmailChange,
} from "controllers";
import { UserRole } from "controllers/users/types_users";
import { Router, Response, NextFunction } from "express";
import {
  ensureUserIs,
  ensureUserIsOnboarding,
  validateJwtToken,
} from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  addressIdParamSchema,
  cookProfileSchema,
  createAddressSchema,
  requestEmailChangeSchema,
  riderProfileSchema,
  updateAddressSchema,
  updateUserProfileSchema,
  verifyEmailChangeSchema,
} from "./validation.users";

const router = Router();

router.use(validateJwtToken);

router.get(
  "/",
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await getUserProfile(req.userId));
  }),
);

router.patch(
  "/",
  validateInput(updateUserProfileSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { firstName, lastName, phoneNumber } = req.body;
    const user = await updateUserProfile(req.userId, {
      firstName,
      lastName,
      phoneNumber,
    });
    res.json(user);
  }),
);

router.post(
  "/email/change",
  validateInput(requestEmailChangeSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    await requestEmailChange(req.userId, req.body.newEmail);
    res.status(202).json({ message: "A code has been sent to the new email" });
  }),
);

router.post(
  "/email/change/verify",
  validateInput(verifyEmailChangeSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { newEmail, code } = req.body;
    res.json(await verifyEmailChange(req.userId, newEmail, code));
  }),
);

const customer = ensureUserIs(UserRole.CUSTOMER);

router.get(
  "/addresses",
  customer,
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json({ addresses: await listAddresses(req.userId) });
  }),
);

router.post(
  "/addresses",
  customer,
  validateInput(createAddressSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.status(201).json(await createAddress(req.userId, req.body));
  }),
);

router.get(
  "/addresses/:addressId",
  customer,
  validateInput(addressIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await getAddress(req.userId, req.params.addressId));
  }),
);

router.patch(
  "/addresses/:addressId",
  customer,
  validateInput(addressIdParamSchema, "params"),
  validateInput(updateAddressSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await updateAddress(req.userId, req.params.addressId, req.body));
  }),
);

router.delete(
  "/addresses/:addressId",
  customer,
  validateInput(addressIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    await deleteAddress(req.userId, req.params.addressId);
    res.sendStatus(204);
  }),
);

router.post(
  "/addresses/:addressId/default",
  customer,
  validateInput(addressIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await setDefaultAddress(req.userId, req.params.addressId));
  }),
);

router.get(
  "/cook_profile",
  ensureUserIsOnboarding(UserRole.COOK),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await getCookProfile(req.userId));
  }),
);

router.put(
  "/cook_profile",
  ensureUserIsOnboarding(UserRole.COOK),
  validateInput(cookProfileSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await updateCookProfile(req.userId, req.body));
  }),
);

router.get(
  "/rider_profile",
  ensureUserIsOnboarding(UserRole.RIDER),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await getRiderProfile(req.userId));
  }),
);

router.put(
  "/rider_profile",
  ensureUserIsOnboarding(UserRole.RIDER),
  validateInput(riderProfileSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    res.json(await updateRiderProfile(req.userId, req.body));
  }),
);

export default router;
