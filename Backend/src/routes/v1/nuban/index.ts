// import { UserRole } from "controllers/users/types_users";
// import { Router, Response } from "express";
// import { validateJwtToken, ensureUserIs } from "routes/middlewares";
// import { asyncWrapper } from "utils/helpers";
// import { IRequest } from "utils/types";
// import { claimNuban } from "controllers/nuban";

// const router = Router();

// router.use(validateJwtToken);

// router.post(
//   "/claim",
//   ensureUserIs(UserRole.CUSTOMER),
//   asyncWrapper(async (req: IRequest, res: Response) => {
//     const { userId } = req;
//     const result = await claimNuban(userId);
//     res.status(201).json(result);
//   }),
// );

// export default router;
