import { sweepDiditWebhookEvents } from "controllers/didit";

export async function sweepDiditWebhooks(): Promise<void> {
  await sweepDiditWebhookEvents();
}
