import { UserRole } from "controllers/users/types_users";
import { Router, Response } from "express";
import { validateJwtToken, ensureUserIs } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { adminRevokeUserSessions } from "controllers/admin";
import { userIdParamSchema } from "./validations.admin";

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

export default router;
