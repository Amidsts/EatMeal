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
import appConfig from "configs";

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
    res.json(result);
  }),
);

router.get(
  "/refresh-token",
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const token = req.cookies?.refreshToken as string | undefined;
    if (!token) throw new RouteError("No refresh token provided");

    const { accessToken, newRefreshToken, expiresAt } =
      await refreshToken(token);

    res.cookie("refreshToken", newRefreshToken, {
      httpOnly: true,
      secure: !appConfig.isDev,
      sameSite: "strict",
      expires: expiresAt,
    });

    res.json({ accessToken, newRefreshToken, expiresAt });
  }),
);

router.post(
  "/logout",
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const token = req.cookies?.refreshToken as string | undefined;
    if (token) await logout(token);
    res.clearCookie("refreshToken", {
      httpOnly: true,
      secure: !appConfig.isDev,
      sameSite: "strict",
    });
    res.status(200);
  }),
);

export default router;
