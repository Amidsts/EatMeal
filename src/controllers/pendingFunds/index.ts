import { EntityManager } from "typeorm";
import { RouteError } from "configs/errors";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { AppDataSource } from "models/datasource";
import { PendingFundEntity } from "models/pendingFund/pending_fund.entity";
import {
  PendingFundReferenceType,
  PendingFundStatus,
} from "models/pendingFund/pending_fund.types";
import { errors } from "utils/errors";
import { compareValue, subtractValue, toMoney } from "utils/money";
import { Currency } from "utils/types";

export async function getAccountBalanceAndPendingFunds(
  {
    userId,
    currency,
    pendingFundId,
  }: { userId: string; currency: Currency; pendingFundId?: string },
  manager: EntityManager = AppDataSource.manager,
): Promise<{
  pendingBalance: string;
  totalBalance: string;
  availableBalance: string;
}> {
  const accountBalance = await manager
    .getRepository(AccountBalanceEntity)
    .findOneBy({ userId, currency });
  if (!accountBalance) throw new RouteError(errors.WALLET_NOT_FOUND, 404);

  const pendingQuery = manager
    .getRepository(PendingFundEntity)
    .createQueryBuilder("fund")
    .select("COALESCE(SUM(fund.amount), 0)", "pendingFunds")
    .where("fund.user_id = :userId", { userId })
    .andWhere("fund.currency = :currency", { currency })
    .andWhere("fund.status = :status", { status: PendingFundStatus.PENDING });
  if (pendingFundId) {
    pendingQuery.andWhere("fund.id <> :pendingFundId", { pendingFundId });
  }
  const { pendingFunds }: { pendingFunds: string } =
    (await pendingQuery.getRawOne()) || {
      pendingFunds: "0",
    };

  return {
    pendingBalance: toMoney(pendingFunds),
    totalBalance: toMoney(accountBalance.balance),
    availableBalance: subtractValue(accountBalance.balance, pendingFunds),
  };
}

export async function createPendingFund(
  data: {
    userId: string;
    amount: string;
    currency: Currency;
    referenceType: PendingFundReferenceType;
    referenceId: string;
  },
  manager?: EntityManager,
): Promise<PendingFundEntity> {
  const { userId, amount, currency } = data;

  const blockFunds = async (manager: EntityManager) => {
    await manager.getRepository(AccountBalanceEntity).findOne({
      where: { userId, currency },
      lock: { mode: "pessimistic_write" },
    });
    const { availableBalance } = await getAccountBalanceAndPendingFunds(
      { userId, currency },
      manager,
    );
    if (compareValue(availableBalance, amount) < 0) {
      throw new RouteError(errors.WALLET_INSUFFICIENT_BALANCE, 400);
    }
    return manager.getRepository(PendingFundEntity).save({ ...data });
  };

  return manager ? blockFunds(manager) : AppDataSource.transaction(blockFunds);
}
