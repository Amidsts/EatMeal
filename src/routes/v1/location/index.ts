import { Router, Request, Response } from "express";
import { reverseGeocode } from "controllers";
import { validateJwtToken } from "routes/middlewares";
import { rateLimitByUser } from "routes/middlewares/rateLimitByUser";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { reverseGeocodeSchema } from "./validation.location";

// Mounted at the v1 root so the URL stays /geo/reverse. Auth is per
// route: router-level middleware here would run for every v1 request.
const router = Router();

router.get(
  "/geo/reverse",
  validateJwtToken,
  rateLimitByUser("geo:reverse", 30, 60),
  validateInput(reverseGeocodeSchema, "query"),
  asyncWrapper(async (req: Request, res: Response) => {
    const { lat, lng } = req.query as unknown as { lat: number; lng: number };
    res.json(await reverseGeocode({ latitude: lat, longitude: lng }));
  }),
);

export default router;
