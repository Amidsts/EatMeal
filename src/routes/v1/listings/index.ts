import { Router, Response } from "express";
import {
  createListing,
  discoverListings,
  getListing,
  getListings,
  getPublicListing,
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
  discoverListingsSchema,
  getListingsSchema,
  listingIdParamSchema,
  publishListingSchema,
  updateListingSchema,
} from "./validation.listings";

const router = Router();

router.use(validateJwtToken);

router.post(
  "/",
  ensureUserIs([UserRole.COOK], [UserStatus.ACTIVE]),
  validateInput(createListingSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const listing = await createListing(req.userId, req.body);
    res.status(200).json(listing);
  }),
);

router.get(
  "/",
  ensureUserIs([UserRole.COOK], [UserStatus.ACTIVE]),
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
  ensureUserIs([UserRole.COOK], [UserStatus.ACTIVE]),
  validateInput(listingIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(await getListing(req.userId, req.params.listingId));
  }),
);

router.post(
  "/:listingId/publish",
  ensureUserIs([UserRole.COOK], [UserStatus.ACTIVE]),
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
  ensureUserIs([UserRole.COOK], [UserStatus.ACTIVE]),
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

ensureUserIs([UserRole.CUSTOMER], [UserStatus.ACTIVE]);

router.get(
  "/discover",
  validateInput(discoverListingsSchema, "query"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(
      await discoverListings({
        ...(req.query as any),
        customerId: req.userId,
      }),
    );
  }),
);

router.get(
  "/discover/:listingId",
  validateInput(listingIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(await getPublicListing(req.params.listingId));
  }),
);

export default router;
