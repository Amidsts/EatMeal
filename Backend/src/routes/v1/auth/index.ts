import { Router, Request, Response, NextFunction } from "express";
import {
  acceptInvitationSchema,
  invitationTokenParamSchema,
  emailOnlySchema,
  refreshTokenSchema,
  selectRoleSchema,
  signUpSchema,
  verifyOtpSchema,
} from "./validation.auth";
import { validateInput } from "routes/middlewares/validateInput";
import { validateJwtToken } from "routes/middlewares";
import { rateLimitByEmail } from "routes/middlewares/rateLimitByEmail";
import {
  acceptInvitation,
  getInvitationByToken,
  refreshToken,
  resendOtp,
  selectRole,
  signIn,
  signOut,
  signUp,
  verifyAuthOtp,
} from "controllers";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import {
  applySessionResponse,
  clearRefreshTokenCookie,
  readRefreshToken,
} from "utils/cookies";
import { SessionDevice } from "models/session/session.types";

const router = Router();

const VERIFICATION_PENDING = {
  message: "If the email can receive a code, one has been sent",
};

function sessionDevice(req: Request): SessionDevice {
  return {
    ...req.body.device,
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
}

router.post(
  "/signup",
  validateInput(signUpSchema),
  rateLimitByEmail("signup", 5),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { firstName, lastName, email, phoneNumber } = req.body;

    await signUp({ firstName, lastName, email, phoneNumber });
    res.status(202).json({ message: "A verification code has been sent to your email" });
  }),
);

router.post(
  "/signin",
  validateInput(emailOnlySchema),
  rateLimitByEmail("signin", 5),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    await signIn(req.body.email);
    res.status(202).json(VERIFICATION_PENDING);
  }),
);

router.post(
  "/otp/verify",
  validateInput(verifyOtpSchema),
  rateLimitByEmail("verify", 10),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { email, code } = req.body;
    const result = await verifyAuthOtp({ email, code, device: sessionDevice(req) });
    res.json(applySessionResponse(res, result));
  }),
);

router.post(
  "/otp/resend",
  validateInput(emailOnlySchema),
  rateLimitByEmail("resend", 5),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    await resendOtp(req.body.email);
    res.status(202).json(VERIFICATION_PENDING);
  }),
);

router.post(
  "/token/refresh",
  validateInput(refreshTokenSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const token = readRefreshToken(req);
    if (!token) {
      throw new RouteError(errors.SESSION_EXPIRED, 401);
    }

    const result = await refreshToken(token).catch((err) => {
      clearRefreshTokenCookie(res);
      throw err;
    });

    res.json(applySessionResponse(res, result));
  }),
);

router.post(
  "/signout",
  validateJwtToken,
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    await signOut(req.sessionId!);
    clearRefreshTokenCookie(res);
    res.sendStatus(204);
  }),
);

router.post(
  "/role",
  validateJwtToken,
  validateInput(selectRoleSchema),
  asyncWrapper(async (req: IRequest, res: Response, _next: NextFunction) => {
    const result = await selectRole({ userId: req.userId, role: req.body.role });
    res.status(201).json(result);
  }),
);

router.get(
  "/admin_invitations/:token",
  validateInput(invitationTokenParamSchema, "params"),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    res.json(await getInvitationByToken(req.params.token));
  }),
);

router.post(
  "/admin_invitations/accept",
  validateInput(acceptInvitationSchema),
  asyncWrapper(async (req: Request, res: Response, _next: NextFunction) => {
    const { token, firstName, lastName, phoneNumber } = req.body;
    const result = await acceptInvitation({
      token,
      firstName,
      lastName,
      phoneNumber,
      device: sessionDevice(req),
    });
    res.status(201).json(applySessionResponse(res, result));
  }),
);

export default router;
