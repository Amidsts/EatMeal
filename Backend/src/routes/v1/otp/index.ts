import { Router, Request, Response, NextFunction } from "express";
import { validateInput } from "routes/middlewares/validateInput";
import { resendOtpSchema, verifyOtpSchema } from "./validation.otp";
import { resendOtp, verifyAuthOtp } from "controllers";
import { asyncWrapper } from "utils/helpers";
import { applySessionResponse } from "utils/cookies";
import { rateLimitByEmail } from "routes/middlewares/rateLimitByEmail";

const router = Router();

router.post(
  "/resend",
  validateInput(resendOtpSchema),
  rateLimitByEmail("otp:resend", 5),
  asyncWrapper(async (req: Request, res: Response) => {
    const { email } = req.body;
    const result = await resendOtp(email);
    res.json(result);
  }),
);

router.post(
  "/verify",
  validateInput(verifyOtpSchema),
  rateLimitByEmail("otp:verify", 5),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { email, code } = req.body;
    const result = await verifyAuthOtp(email, code);
    res.json(applySessionResponse(res, result));
  }),
);

export default router;
