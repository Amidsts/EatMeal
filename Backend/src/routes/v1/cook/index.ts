import { Router } from "express";
import {
  requireAuth,
  validateJwtToken,
} from "routes/middlewares";
import { ensureUserIsACook } from "routes/middlewares/ensureUserIsACook";

const router = Router();

router.use(
  validateJwtToken,
  requireAuth,
  ensureUserIsACook,
);

export default router;
