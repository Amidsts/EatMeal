import { Router, Response } from "express";
import { requireAuth, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import {
  createFeatureFlag,
  deleteFeatureFlag,
  getFeatureFlagByKey,
  getFeatureFlags,
  updateFeatureFlag,
} from "controllers/featureFlag";
import {
  createFeatureFlagSchema,
  featureFlagKeyParamSchema,
  updateFeatureFlagSchema,
} from "./validations.featureFlag";

const router = Router();

router.use(validateJwtToken, requireAuth);

router.post(
  "/",
  validateInput(createFeatureFlagSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { key, keyType, value } = req.body;
    const { userId: adminId } = req;
    const result = await createFeatureFlag({ key, keyType, value, adminId });
    res.status(201).json(result);
  }),
);

router.patch(
  "/:key",
  validateInput(featureFlagKeyParamSchema, "params"),
  validateInput(updateFeatureFlagSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { key } = req.params;
    const { value } = req.body;
    const { userId: adminId } = req;
    const result = await updateFeatureFlag({ key, value, adminId });
    res.json(result);
  }),
);

router.get(
  "/",
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { userId: adminId } = req;
    const result = await getFeatureFlags(adminId);
    res.json(result);
  }),
);

router.get(
  "/:key",
  validateInput(featureFlagKeyParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { key } = req.params;
    const { userId: adminId } = req;
    const result = await getFeatureFlagByKey({ key, adminId });
    res.json(result);
  }),
);

router.delete(
  "/:key",
  validateInput(featureFlagKeyParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { key } = req.params;
    const { userId: adminId } = req;
    const result = await deleteFeatureFlag({ key, adminId });
    res.json(result);
  }),
);

export default router;
