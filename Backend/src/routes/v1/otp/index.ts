import { Router, Request, Response, NextFunction } from "express";
import { validateInput } from "middlewares/validateInput";
import { resendOtpSchema, verifyOtpSchema } from "./validation.otp";
import { resendOtp, verifyAuthOtp } from "controllers";
import { asyncWrapper } from "utils/helpers";
import appConfig from "configs";

const router = Router();

router.post(
  "/resend",
  validateInput(resendOtpSchema),
  asyncWrapper(async (req: Request, res: Response) => {
    const { email } = req.body;
    const result = await resendOtp(email);
    res.json(result);
  }),
);

router.post(
  "/auth/verify",
  validateInput(verifyOtpSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { email, code } = req.body;
    const result = await verifyAuthOtp(email, code);

    const { refreshToken, refreshTokenExpiresAt } = result;
    if (refreshToken && refreshTokenExpiresAt) {
      res.cookie("refreshToken", refreshToken, {
        httpOnly: true,
        secure: !appConfig.isDev,
        sameSite: "strict",
        expires: refreshTokenExpiresAt,
      });
    }

    res.json(result);
  }),
);

export default router;
