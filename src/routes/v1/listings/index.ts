import { Router, Response } from "express";
import {
  createListing,
  getListing,
  getListings,
  publishListing,
  updateListing,
} from "controllers";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { ensureUserIs, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  createListingSchema,
  getListingsSchema,
  listingIdParamSchema,
  publishListingSchema,
  updateListingSchema,
} from "./validation.listings";

const router = Router();

router.use(
  validateJwtToken,
  ensureUserIs([UserRole.COOK], [UserStatus.ACTIVE]),
);

router.post(
  "/",
  validateInput(createListingSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const listing = await createListing(req.userId, req.body);
    res.status(200).json(listing);
  }),
);

router.get(
  "/",
  validateInput(getListingsSchema, "query"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { startDate, endDate } = req.query as {
      startDate?: string;
      endDate?: string;
    };
    res.json(await getListings({ cookId: req.userId, startDate, endDate }));
  }),
);

router.get(
  "/:listingId",
  validateInput(listingIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(await getListing(req.userId, req.params.listingId));
  }),
);

router.post(
  "/:listingId/publish",
  validateInput(listingIdParamSchema, "params"),
  validateInput(publishListingSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(
      await publishListing(req.userId, req.params.listingId, req.body.version),
    );
  }),
);

router.put(
  "/:listingId",
  validateInput(listingIdParamSchema, "params"),
  validateInput(updateListingSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(
      await updateListing({
        cookId: req.userId,
        listingId: req.params.listingId,
        ...req.body,
      }),
    );
  }),
);

export default router;
