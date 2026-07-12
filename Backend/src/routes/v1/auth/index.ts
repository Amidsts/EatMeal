import { Router, Request, Response, NextFunction } from "express";
import {
  emailLoginSchema,
  emailSignUpSchema,
  googleAuthSchema,
} from "./validation.auth";
import { validateInput } from "middlewares/validateInput";
import {
  emailLogin,
  emailSignUp,
  googleAuth,
  logout,
  refreshToken,
} from "controllers";
import { asyncWrapper } from "utils/helpers";
import { RouteError } from "configs/errors";
import { applyLoginResponse, clearRefreshTokenCookie } from "utils/cookies";

const router = Router();

router.post(
  "/email/signup",
  validateInput(emailSignUpSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { email } = req.body;

    await emailSignUp(email);
    res.status(201);
  }),
);

router.post(
  "/email/login",
  validateInput(emailLoginSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { email } = req.body;

    await emailLogin(email);
    res.status(200);
  }),
);

router.post(
  "/google/callback",
  validateInput(googleAuthSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { googleToken } = req.body;

    const result = await googleAuth({ googleToken });
    res.json(applyLoginResponse(res, result));
  }),
);

router.get(
  "/refresh-token",
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const token = req.cookies?.refreshToken as string | undefined;
    if (!token) throw new RouteError("No refresh token provided");

    const { accessToken, newRefreshToken, expiresAt } =
      await refreshToken(token);

    res.json(
      applyLoginResponse(res, {
        accessToken,
        refreshToken: newRefreshToken,
        refreshTokenExpiresAt: expiresAt,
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
    res.status(200);
  }),
);

export default router;
