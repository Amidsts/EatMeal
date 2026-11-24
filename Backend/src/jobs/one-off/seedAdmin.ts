import appConfig from "configs";
import { UserEntity } from "models/users/users.entity";
import { UserRole } from "controllers/users/types_users";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "SeedAdmin");

export async function seedAdmin() {
  const email = appConfig.adminSeedEmail.trim().toLowerCase();
  if (!email) {
    logger.info("ADMIN_SEED_EMAIL not set, skipping admin seed", {});
    return;
  }

  await UserEntity.createQueryBuilder()
    .insert()
    .into(UserEntity)
    .values({
      email,
      role: UserRole.ADMIN,
      firstName: "Admin",
      lastName: "EatMeal",
      emailVerified: true,
    })
    .orIgnore()
    .execute();

  logger.info("admin seed done", { email });
}
