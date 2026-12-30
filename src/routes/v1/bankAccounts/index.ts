import { Router, Response } from "express";
import { getBanks, resolveBankAccount } from "controllers/bankAccounts";
import { UserRole } from "controllers/users/types_users";
import { ensureUserIs, validateJwtToken } from "routes/middlewares";
import { validateInput } from "routes/middlewares/validateInput";
import { asyncWrapper } from "utils/helpers";
import { IRequest } from "utils/types";
import { addBankAccountSchema } from "./validations.bankAccounts";

const router = Router();

router.use(validateJwtToken, ensureUserIs([UserRole.COOK, UserRole.RIDER]));

router.post(
  "/resolve",
  validateInput(addBankAccountSchema),
  asyncWrapper(async (req: IRequest, res: Response) => {
    const { accountNumber, bankCode } = req.body;
    const bankAccount = await resolveBankAccount({
      userId: req.userId,
      accountNumber,
      bankCode,
    });
    res.status(201).json(bankAccount);
  }),
);

router.get(
  "/banks",
  asyncWrapper(async (req: IRequest, res: Response) => {
    const banks = await getBanks(req.userId);
    res.json(banks);
  }),
);

export default router;
