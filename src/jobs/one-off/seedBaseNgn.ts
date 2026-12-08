import { UserEntity } from "models/users/users.entity";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { AppDataSource } from "models/datasource";
import { UserRole, UserStatus } from "controllers/users/types_users";
import createLogger, { ModuleType } from "utils/logger";
import { getBaseUserId } from "models/ledgerEntries/type";
import { Currency } from "utils/types";

const logger = createLogger(ModuleType.Job, "SeedBaseNgn");

// Idempotent: safe to re-run, and safe when several instances boot at once.
// ON CONFLICT DO NOTHING on both rows, so an existing user (seeded before the
// account_balances table existed) still gets its balance row backfilled.
export async function seedBaseNgn() {
  await AppDataSource.transaction(async (manager) => {
    await manager
      .createQueryBuilder()
      .insert()
      .into(UserEntity)
      .values({
        id: getBaseUserId("NGN"),
        role: UserRole.SYSTEM,
        status: UserStatus.ACTIVE,
        email: "base.ngn@system.eatmeal.internal",
        firstName: "base",
        lastName: "ngn",
        emailVerifiedAt: () => "now()",
        activatedAt: () => "now()",
      })
      .orIgnore()
      .execute();

    await manager
      .createQueryBuilder()
      .insert()
      .into(AccountBalanceEntity)
      .values({
        userId: getBaseUserId(Currency.NGN),
        currency: Currency.NGN,
        balance: "0",
      })
      .orIgnore()
      .execute();
  });

  logger.info("Ensured base_ngn system user and NGN account balance.", {});
}
