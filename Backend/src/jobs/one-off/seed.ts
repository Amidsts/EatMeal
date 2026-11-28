import appConfig from "configs";
import { createDbConnection, closeDbConnection } from "models/dbConnection";
import createLogger, { ModuleType } from "utils/logger";
import { populateLocation } from "./populateLocation";
import { seedBaseNgn } from "./seedBaseNgn";
import { seedAdmin } from "./seedAdmin";

const logger = createLogger(ModuleType.Job, "Seed");

// Release step, run after migrations: `pnpm seed`. Every seeder is idempotent.
(async () => {
  await createDbConnection();

  await populateLocation();
  await seedBaseNgn();
  await seedAdmin();
  if (appConfig.isDev) {
    // mock data, dev only; loaded lazily so a broken mock never blocks the release seed
    const { seedCooks } = await import("./seedCooks");
    await seedCooks();
  }

  logger.info("seed complete", { environment: appConfig.environment });
  await closeDbConnection();
})().catch(async (error) => {
  logger.error("seed failed", { error: error.message });
  await closeDbConnection();
  process.exit(1);
});
