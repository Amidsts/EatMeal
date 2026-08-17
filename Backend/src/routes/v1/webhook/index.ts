import { Router, Request, Response, NextFunction } from "express";
import { asyncWrapper } from "utils/helpers";

const router = Router();

router.post(
  "/paystack/callback",
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    //...
  }),
);

export default router;