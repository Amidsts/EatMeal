import { Router, Request, Response, NextFunction } from "express";
import {
  emailLoginSchema,
  emailSignUpSchema,
  googleAuthSchema,
  refreshTokenSchema,
} from "./validation.auth";
import { validateInput } from "middlewares/validateInput";
import { emailLogin, emailSignUp, googleAuth, refreshToken } from "controllers";
import { asyncWrapper } from "utils/helpers";
import { validateJwtToken } from "middlewares";
import { IRequest } from "utils/types";

const router = Router();

router.post(
  "/email/signup",
  validateInput(emailSignUpSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { email } = req.body;

    const result = await emailSignUp(email);
    res.json(result);
  }),
);

router.post(
  "/email/login",
  validateInput(emailLoginSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { email } = req.body;

    const result = await emailLogin(email);
    res.json(result);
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
  validateJwtToken(true),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const userId = req.userId as string

    const result = await refreshToken(userId);
    res.json(result);
  }),
);

export default router;
