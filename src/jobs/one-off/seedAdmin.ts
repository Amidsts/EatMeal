import appConfig from "configs";
import { UserEntity } from "models/users/users.entity";
import { ConfigEntryEntity } from "models/configEntry/config_entry.entity";
import { ConfigValueType } from "models/configEntry/config_entry.types";
import { ConfigKeys } from "controllers/config/configKeys";
import { UserRole, UserStatus } from "controllers/users/types_users";
import { phoneNumberSchema } from "routes/validations/phone";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "SeedAdmin");

export async function seedAdmin() {
  const email = appConfig.adminSeedEmail.trim().toLowerCase();
  if (!email) {
    logger.info("ADMIN_SEED_EMAIL not set, skipping admin seed", {});
    return;
  }

  const { value: phoneNumber, error } = phoneNumberSchema.validate(
    appConfig.adminSeedPhone,
  );
  if (error) throw new Error("ADMIN_SEED_PHONE must be a valid phone number");

  await UserEntity.createQueryBuilder()
    .insert()
    .into(UserEntity)
    .values({
      email,
      phoneNumber,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      firstName: "Admin",
      lastName: "EatMeal",
      emailVerifiedAt: () => "now()",
      activatedAt: () => "now()",
    })
    .orIgnore()
    .execute();

  const admin = await UserEntity.findOneByOrFail({ email });

  await ConfigEntryEntity.createQueryBuilder()
    .insert()
    .into(ConfigEntryEntity)
    .values({
      key: ConfigKeys.ADMIN_INVITE_WHITELISTED_ADMINS,
      value: [admin.id],
      valueType: ConfigValueType.ARRAY,
      description: "Admin user IDs allowed to create and revoke admin invitations",
    })
    .orIgnore()
    .execute();

  logger.info("admin seed done", { email, adminId: admin.id });
}
