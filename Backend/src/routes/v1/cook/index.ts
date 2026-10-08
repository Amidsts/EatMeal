import { Router } from "express";
import {
  requireAuth,
  requireCompleteProfile,
  validateJwtToken,
} from "middlewares";
import { ensureUserIsACook } from "middlewares/ensureUserIsACook";

const router = Router();

router.use(
  validateJwtToken,
  requireAuth,
  requireCompleteProfile,
  ensureUserIsACook,
);

export default router;
