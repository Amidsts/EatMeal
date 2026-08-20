import createLogger, { ModuleType } from "utils/logger";

// import "./notification";
import "./paystack";

const logger = createLogger(ModuleType.Job, "WORKERS");

logger.info("workers started", {
  workers: ["Notifications", "PaystackWebhookEvents"],
});
