import { Router, Request, Response } from "express";
import { getServiceAreaCities, reverseGeocode } from "controllers";
import { validateJwtToken } from "routes/middlewares";
import { rateLimitByUser } from "routes/middlewares/rateLimitByUser";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { reverseGeocodeSchema } from "./validation.location";

// Mounted at the v1 root so the URLs stay /geo/reverse and /service-areas. Auth is per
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

router.get(
  "/service-areas",
  asyncWrapper(async (_req: Request, res: Response) => {
    res.json(await getServiceAreaCities());
  }),
);

export default router;
