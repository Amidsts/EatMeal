import { UserRole } from "controllers/users/types_users";
import { Router, Response } from "express";
import { validateJwtToken, ensureUserIs } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { revokeUserSessions } from "controllers/admin";
import {
  adminGetKycSubmission,
  getKycSubmissions,
  approveKycSubmission,
  rejectKycSubmission,
} from "controllers/kyc";
import {
  createInvitation,
  listInvitations,
  revokeInvitation,
} from "controllers/admin/invitations";
import {
  listKycSubmissionsQuerySchema,
  rejectKycSubmissionSchema,
  submissionIdParamSchema,
} from "routes/v1/kyc/validation.kyc";
import {
  getConfigEntry,
  listConfigEntries,
  updateConfigEntry,
} from "controllers/config";
import {
  configKeyParamSchema,
  updateConfigSchema,
  userIdParamSchema,
  createInvitationSchema,
  invitationIdParamSchema,
  listInvitationsQuerySchema,
} from "./validations.admin";

const router = Router();

router.use(validateJwtToken, ensureUserIs(UserRole.ADMIN));

router.post(
  "/users/:id/revoke-sessions",
  validateInput(userIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const result = await revokeUserSessions({
      adminId: req.userId,
      userId: req.params.id,
    });
    res.json(result);
  }),
);

router.get(
  "/config",
  asyncWrapper(async (req: IRequest, res: Response) => {
    const result = await listConfigEntries({ adminId: req.userId });
    res.json(result);
  }),
);

router.get(
  "/config/:key",
  validateInput(configKeyParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const result = await getConfigEntry({
      key: req.params.key,
      adminId: req.userId,
    });
    res.json(result);
  }),
);

router.put(
  "/config",
  validateInput(updateConfigSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { key, value } = req.body;
    const result = await updateConfigEntry({
      key,
      value,
      adminId: req.userId,
    });
    res.json(result);
  }),
);

router.get(
  "/kyc/submissions",
  validateInput(listKycSubmissionsQuerySchema, "query"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { status, page, per_page } = req.query as Record<string, any>;
    res.json(
      await getKycSubmissions({
        status,
        page: page && Number(page),
        perPage: per_page && Number(per_page),
      }),
    );
  }),
);

router.get(
  "/kyc/submissions/:submissionId",
  validateInput(submissionIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(await adminGetKycSubmission(req.userId, req.params.submissionId));
  }),
);

router.post(
  "/kyc/submissions/:submissionId/approve",
  validateInput(submissionIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(await approveKycSubmission(req.userId, req.params.submissionId));
  }),
);

router.post(
  "/kyc/submissions/:submissionId/reject",
  validateInput(submissionIdParamSchema, "params"),
  validateInput(rejectKycSubmissionSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(
      await rejectKycSubmission(req.userId, req.params.submissionId, {
        note: req.body.note,
      }),
    );
  }),
);

router.get(
  "/invitations",
  validateInput(listInvitationsQuerySchema, "query"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { status, page, per_page } = req.query as Record<string, any>;
    res.json(
      await listInvitations({
        status,
        page: page && Number(page),
        perPage: per_page && Number(per_page),
      }),
    );
  }),
);

router.post(
  "/invitations",
  validateInput(createInvitationSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.status(201).json(await createInvitation(req.userId, req.body.email));
  }),
);

router.post(
  "/invitations/:invitationId/revoke",
  validateInput(invitationIdParamSchema, "params"),
  asyncWrapper(async (req: IRequest, res: Response) => {
    res.json(await revokeInvitation(req.userId, req.params.invitationId));
  }),
);

export default router;
