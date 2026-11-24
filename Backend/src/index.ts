import app from "configs/app";
import appConfig from "./configs";
import createLogger, { ModuleType } from "utils/logger";
import { createDbConnection } from "models/dbConnection";
import { populateLocation } from "jobs/one-off/populateLocation";
import { seedCooks } from "jobs/one-off/seedCooks";
import { seedBaseNgn } from "jobs/one-off/seedBaseNgn";
import { seedAdmin } from "jobs/one-off/seedAdmin";
// import "configs/notificationLibrary/firebase";

const logger = createLogger(ModuleType.Entry, "ENTRY");
const { port, environment } = appConfig;

(async () => {
  if (!environment) {
    logger.error("Node environment not found");
    process.exit(1);
  }

  logger.info("Starting the server...", {});

  try {
    await createDbConnection();
    logger.info(
      `Connected to eatMeal database in ${environment} environment`,
      {},
    );
  } catch (error) {
    logger.error(
      `Error connecting to eatMeal database in ${environment} environment`,
      {
        reason: error.message,
        error,
      },
    );
    throw error;
  }

  //TODO: this could be a one-off job, we can remove it after the first run
  await populateLocation();
  await seedBaseNgn();
  await seedAdmin();
  await seedCooks();

  app.listen(port, () => {
    logger.info(
      `${environment?.toLocaleUpperCase()} is running on port ${port}...`,
      {},
    );
  });
})().catch((error) => {
  logger.error(`Error starting the server: ${error.message}`, { error });
  process.exit(1);
});
