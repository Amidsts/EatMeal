import { Router, Response } from "express";
import { requireAuth, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { createFeatureFlag, updateFeatureFlag } from "controllers/featureFlag";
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
    const result = await updateFeatureFlag({ key, value });
    res.json(result);
  }),
);

export default router;
