import { UserRole } from "controllers/users/types_users";
import { Router } from "express";
import { validateJwtToken, ensureUserIs } from "routes/middlewares";

const router = Router();

router.use(
  validateJwtToken,

  ensureUserIs(UserRole.COOK),
);

export default router;
