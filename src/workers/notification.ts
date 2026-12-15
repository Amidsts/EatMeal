import { Worker } from "bullmq";
import { redisClient as connection } from "configs/redis";
import { sendBulkPushNotifications } from "configs/notificationLibrary/firebase/handler";
import { batchPushNotification } from "configs/notificationLibrary/firebase/notificationMessages";
import createLogger, { ModuleType } from "utils/logger";

const logger = createLogger(ModuleType.Job, "NOTIFICATIONS");

new Worker(
  "Notifications",
  async (job) => {
//     if (job.name === "newMeal") {
//       const { mealId, cookId, title, body } = job.data;
//       logger.info("processing newMeal notification job", { mealId, cookId, title, body });
//
//       await batchPushNotification((tokens: string[]) =>
//         sendBulkPushNotifications(tokens, title, body),
//       );
//     }
  },
  {
    connection
  },
);
