// import { Router, Response } from "express";
// import { validateJwtToken } from "routes/middlewares";
// import { validateInput } from "routes/middlewares/validateInput";
// import { asyncWrapper } from "utils/helpers";
// import { IRequest } from "utils/types";
// import { addBankAccount, getActiveBankAccount } from "controllers";
// import { addBankAccountSchema } from "./validations.bankAccounts";

// const router = Router();

// router.use(validateJwtToken);

// router.post(
//   "/",
//   validateInput(addBankAccountSchema),
//   asyncWrapper(async (req: IRequest, res: Response) => {
//     const { accountNumber, bankCode } = req.body;
//     const result = await addBankAccount({
//       userId: req.userId,
//       accountNumber,
//       bankCode,
//     });
//     res.status(201).json(result);
//   }),
// );

// router.get(
//   "/current",
//   asyncWrapper(async (req: IRequest, res: Response) => {
//     const result = await getActiveBankAccount(req.userId);
//     res.json(result);
//   }),
// );

// export default router;
