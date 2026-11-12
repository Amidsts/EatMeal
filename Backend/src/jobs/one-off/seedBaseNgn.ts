import { UserEntity } from "models/users/users.entity";
import { UserRole } from "controllers/users/types_users";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "SeedBaseNgn");

export async function seedBaseNgn() {
  const existing = await UserEntity.findOneBy({ id: "base_ngn" });
  if (existing) return;

  await UserEntity.createUser({
    id: "base_ngn",
    role: UserRole.SYSTEM,
    email: "base_ngn@internal.eatmeal",
    firstName: "Base",
    lastName: "NGN",
    isComplete: true,
  });

  logger.info("Seeded base_ngn system user.", {});
}
