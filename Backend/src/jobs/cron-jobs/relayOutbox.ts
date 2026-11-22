import { OutboxEntity } from "models/outbox/outbox.entity";
import { OutboxStatus } from "models/outbox/outbox.types";
import { publishOutboxEvent } from "controllers/delivery/util_delivery";

export async function relayOutbox(): Promise<void> {
  const events = await OutboxEntity.findBy({ status: OutboxStatus.PENDING });
  for (const event of events) {
    await publishOutboxEvent(event);
  }
}
