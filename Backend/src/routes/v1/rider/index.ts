import { Router, Response } from "express";
import {
  requireAuth,
  requireCompleteProfile,
  validateJwtToken,
} from "routes/middlewares";
import { ensureUserIsARider } from "routes/middlewares/ensureUserIsARider";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  acceptOffer,
  completeDelivery,
  declineOffer,
  getCurrentOffer,
  markAtCook,
  markPickedUp,
  updateRiderAvailability,
} from "controllers/delivery";
import {
  deliveryIdParamSchema,
  offerIdParamSchema,
  riderAvailabilitySchema,
} from "./validations.rider";

const router = Router();

router.use(
  validateJwtToken,
  requireAuth,
  requireCompleteProfile,
  ensureUserIsARider,
);

router.post(
  "/availability",
  validateInput(riderAvailabilitySchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: riderId } = req;
    const { online, latitude, longitude } = req.body;
    const result = await updateRiderAvailability({
      riderId,
      online,
      latitude,
      longitude,
    });
    res.json(result);
  }),
);

router.get(
  "/offers/current",
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: riderId } = req;
    const result = await getCurrentOffer(riderId);
    res.json(result);
  }),
);

router.post(
  "/offers/:offerId/accept",
  validateInput(offerIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: riderId } = req;
    const { offerId } = req.params;
    const result = await acceptOffer(riderId, offerId);
    res.json(result);
  }),
);

router.post(
  "/offers/:offerId/decline",
  validateInput(offerIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: riderId } = req;
    const { offerId } = req.params;
    await declineOffer(riderId, offerId);
    res.sendStatus(200);
  }),
);

router.post(
  "/deliveries/:deliveryId/at-cook",
  validateInput(deliveryIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: riderId } = req;
    const { deliveryId } = req.params;
    const result = await markAtCook({ riderId, deliveryId });
    res.json(result);
  }),
);

router.post(
  "/deliveries/:deliveryId/picked-up",
  validateInput(deliveryIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: riderId } = req;
    const { deliveryId } = req.params;
    const result = await markPickedUp({ riderId, deliveryId });
    res.json(result);
  }),
);

router.post(
  "/deliveries/:deliveryId/complete",
  validateInput(deliveryIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: riderId } = req;
    const { deliveryId } = req.params;
    const result = await completeDelivery({ riderId, deliveryId });
    res.json(result);
  }),
);

export default router;
