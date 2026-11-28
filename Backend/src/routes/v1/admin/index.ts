import { UserRole } from "controllers/users/types_users";
import { Router, Response } from "express";
import { validateJwtToken, ensureUserIs } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { adminRevokeUserSessions } from "controllers/admin";
import {
  getConfigEntry,
  listConfigEntries,
  updateConfigEntry,
} from "controllers/config";
import {
  configKeyParamSchema,
  updateConfigSchema,
  userIdParamSchema,
} from "./validations.admin";

const router = Router();

router.use(validateJwtToken, ensureUserIs(UserRole.ADMIN));

router.post(
  "/users/:id/revoke-sessions",
  validateInput(userIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const result = await adminRevokeUserSessions({
      adminId: req.userId,
      userId: req.params.id,
    });
    res.json(result);
  }),
);

router.get(
  "/config",
  asyncWrapper(async (req: IRequest, res: Response) => {
    const result = await listConfigEntries({ adminId: req.userId });
    res.json(result);
  }),
);

router.get(
  "/config/:key",
  validateInput(configKeyParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const result = await getConfigEntry({
      key: req.params.key,
      adminId: req.userId,
    });
    res.json(result);
  }),
);

router.put(
  "/config",
  validateInput(updateConfigSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { key, value } = req.body;
    const result = await updateConfigEntry({
      key,
      value,
      adminId: req.userId,
    });
    res.json(result);
  }),
);

export default router;
