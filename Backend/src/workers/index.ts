import createLogger, { ModuleType } from "utils/logger";
import { createDbConnection } from "models/dbConnection";

const logger = createLogger(ModuleType.Job, "WORKERS");

(async () => {
  await createDbConnection();

  // await import("./notification");
  await import("./paystack");
  await import("./delivery");

  logger.info("workers started", {
    workers: ["Notifications", "PaystackWebhookEvents", "Delivery"],
  });
})().catch((error) => {
  logger.error("worker process failed to start", { error: error.message });
  process.exit(1);
});
