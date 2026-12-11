import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  BaseEntity,
  Index,
  LessThan,
  IsNull,
  Like,
} from "typeorm";

@Index(["eventId"], { unique: true })
@Entity({ name: "webhook_events" })
export class WebhookEventEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "event_id", type: "varchar" })
  eventId: string;

  @Column({ name: "event_type", type: "varchar" })
  eventType: string;

  @Column({ name: "payload", type: "jsonb" })
  payload: {};

  @Column({
    name: "processed_at",
    type: "timestamp with time zone",
    nullable: true,
  })
  processedAt: Date

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  static async insertData(data: {
    eventId: string;
    eventType: string;
    payload: Record<string, unknown>;
  }): Promise<WebhookEventEntity | null> {
    const result = await this.getRepository()
      .createQueryBuilder()
      .insert()
      .into(WebhookEventEntity)
      .values(data)
      .orIgnore()
      .execute();

    const insertId = result.identifiers[0]?.id;
    if (!insertId) return null;

    return this.findOne({ where: { id: insertId } });
  }

  static async markProcessed(id: string): Promise<void> {
    await this.getRepository().update({ id }, { processedAt: new Date() });
  }

  static async getStuckEvents(
    olderThanMinutes: number = 5,
    eventTypePrefix?: string,
  ): Promise<WebhookEventEntity[]> {
    const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000);
    return this.find({
      where: {
        processedAt: IsNull(),
        createdAt: LessThan(cutoff),
        ...(eventTypePrefix ? { eventType: Like(`${eventTypePrefix}%`) } : {}),
      },
    });
  }
}
