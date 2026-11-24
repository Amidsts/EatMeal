import { Router, Request, Response, NextFunction } from "express";
import { emailLoginSchema, emailSignUpSchema } from "./validation.auth";
import { validateInput } from "routes/middlewares/validateInput";
import { rateLimitByIp } from "routes/middlewares/rateLimitByIp";
import { requireAuth, validateJwtToken } from "routes/middlewares";
import {
  emailLogin,
  emailSignUp,
  logout,
  logoutAllSessions,
  refreshToken,
} from "controllers";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { RouteError } from "configs/errors";
import { applySessionResponse, clearRefreshTokenCookie } from "utils/cookies";

const router = Router();

router.post(
  "/email/signup",
  rateLimitByIp("auth:signup", 10, 60 * 60),
  validateInput(emailSignUpSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { firstName, lastName, email, phone } = req.body;

    await emailSignUp({ firstName, lastName, email, phone });
    res.status(201).json({ message: "OTP code has been sent to your email" });
  }),
);

router.post(
  "/email/login",
  rateLimitByIp("auth:login", 20, 60 * 60),
  validateInput(emailLoginSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { email } = req.body;

    await emailLogin(email);
    res.status(200).json({ message: "OTP code has been sent to your email" });
  }),
);

router.post(
  "/refresh",
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const token = req.cookies?.refreshToken as string | undefined;
    if (!token) throw new RouteError("No refresh token provided", 401);

    const { accessToken, newRefreshToken } = await refreshToken(token);

    res.json(
      applySessionResponse(res, {
        accessToken,
        refreshToken: newRefreshToken,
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

router.post(
  "/logout-all",
  validateJwtToken,
  requireAuth,
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    await logoutAllSessions(req.userId);
    clearRefreshTokenCookie(res);
    res.sendStatus(200);
  }),
);

export default router;
