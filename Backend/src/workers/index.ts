import createLogger, { ModuleType } from "utils/logger";

// import "./notification";
import "./paystack";
import "./orders";

const logger = createLogger(ModuleType.Job, "WORKERS");

logger.info("workers started", {
  workers: ["Notifications", "PaystackWebhookEvents", "OrderExpiry"],
});
