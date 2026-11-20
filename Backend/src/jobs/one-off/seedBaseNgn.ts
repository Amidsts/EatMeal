import { UserEntity } from "models/users/users.entity";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { AppDataSource } from "models/datasource";
import { UserRole } from "controllers/users/types_users";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "SeedBaseNgn");

const BASE_NGN_USER_ID = "base_ngn";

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
        id: BASE_NGN_USER_ID,
        role: UserRole.SYSTEM,
        email: "base_ngn@internal.eatmeal",
        firstName: "Base",
        lastName: "NGN",
        isComplete: true,
      })
      .orIgnore()
      .execute();

    await manager
      .createQueryBuilder()
      .insert()
      .into(AccountBalanceEntity)
      .values({ userId: BASE_NGN_USER_ID, currency: "NGN", balance: "0" })
      .orIgnore()
      .execute();
  });

  logger.info("Ensured base_ngn system user and NGN account balance.", {});
}
