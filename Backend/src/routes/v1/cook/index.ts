import { Router } from "express";
import {
  requireAuth,
  requireCompleteProfile,
  validateJwtToken,
} from "routes/middlewares";
import { ensureUserIsACook } from "routes/middlewares/ensureUserIsACook";

const router = Router();

router.use(
  validateJwtToken,
  requireAuth,
  requireCompleteProfile,
  ensureUserIsACook,
);

export default router;
