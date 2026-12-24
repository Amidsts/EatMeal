import { processStaleDiditWebhookEvents } from "controllers/didit";

export async function processStaleDiditWebhooks(): Promise<void> {
  await processStaleDiditWebhookEvents();
}
