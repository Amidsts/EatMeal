import app from "configs/app";
import appConfig from "./configs";
import createLogger, { ModuleType } from "utils/logger";
import { createDbConnection } from "models/dbConnection";
// import "configs/notificationLibrary/firebase";

const logger = createLogger(ModuleType.Entry, "ENTRY");
const { port, environment } = appConfig;

(async () => {
  if (!environment) {
    logger.error("Node environment not found");
    process.exit(1);
  }

  logger.info("Starting the server...", {});

  await createDbConnection();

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
