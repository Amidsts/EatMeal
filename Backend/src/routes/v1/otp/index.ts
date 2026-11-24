import { Router, Request, Response, NextFunction } from "express";
import { validateInput } from "routes/middlewares/validateInput";
import { resendOtpSchema, verifyOtpSchema } from "./validation.otp";
import { resendOtp, verifyAuthOtp } from "controllers";
import { asyncWrapper } from "utils/helpers";
import { applySessionResponse } from "utils/cookies";
import { rateLimitByIp } from "routes/middlewares/rateLimitByIp";

const router = Router();

router.post(
  "/resend",
  rateLimitByIp("otp:resend", 20, 60 * 60),
  validateInput(resendOtpSchema),
  asyncWrapper(async (req: Request, res: Response) => {
    const { email } = req.body;
    const result = await resendOtp(email);
    res.json(result);
  }),
);

router.post(
  "/verify",
  rateLimitByIp("otp:verify", 30, 60 * 60),
  validateInput(verifyOtpSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { email, code } = req.body;
    const result = await verifyAuthOtp(email, code);
    res.json(applySessionResponse(res, result));
  }),
);

export default router;
