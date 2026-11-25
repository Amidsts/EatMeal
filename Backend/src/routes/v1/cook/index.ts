import { Router } from "express";
import { validateJwtToken } from "routes/middlewares";
import { ensureUserIsACook } from "routes/middlewares/ensureUserIsACook";

const router = Router();

router.use(
  validateJwtToken,

  ensureUserIsACook,
);

export default router;
