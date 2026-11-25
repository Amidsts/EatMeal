import { Router, Request, Response, NextFunction } from "express";
import {
  completeOnboardingSchema,
  emailLoginSchema,
  emailSignUpSchema,
} from "./validation.auth";
import { validateInput } from "routes/middlewares/validateInput";
import { validateJwtToken } from "routes/middlewares";
import {
  completeOnboarding,
  emailLogin,
  emailSignUp,
  logout,
  refreshToken,
} from "controllers";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { RouteError } from "configs/errors";
import { applySessionResponse, clearRefreshTokenCookie } from "utils/cookies";

const router = Router();

router.post(
  "/email/signup",
  validateInput(emailSignUpSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { firstName, lastName, email, phone } = req.body;

    await emailSignUp({ firstName, lastName, email, phone });
    res.status(201).json({ message: "OTP code has been sent to your email" });
  }),
);

router.post(
  "/email/login",
  validateInput(emailLoginSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { email } = req.body;

    await emailLogin(email);
    res.status(200).json({ message: "OTP code has been sent to your email" });
  }),
);

router.post(
  "/complete-onboarding",
  validateJwtToken,
  validateInput(completeOnboardingSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const { intent, cookApplication, riderApplication } = req.body;
    const result = await completeOnboarding({
      userId: req.userId,
      sessionId: req.sessionId,
      intent,
      cookApplication,
      riderApplication,
    });
    res.status(201).json(result);
  }),
);

router.post(
  "/refresh",
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const token = req.cookies?.refreshToken as string | undefined;
    if (!token) throw new RouteError("No refresh token provided", 401);

    const { accessToken, newRefreshToken, refreshTokenExpiresAt } =
      await refreshToken(token).catch((err) => {
        clearRefreshTokenCookie(res);
        throw err;
      });

    res.json(
      applySessionResponse(res, {
        accessToken,
        refreshToken: newRefreshToken,
        refreshTokenExpiresAt,
      }),
    );
  }),
);

router.post(
  "/logout",
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const token = req.cookies?.refreshToken as string | undefined;
    if (token) await logout(token);
    clearRefreshTokenCookie(res);
    res.sendStatus(200);
  }),
);

export default router;
