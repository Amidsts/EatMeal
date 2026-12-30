import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  BaseEntity,
  Index,
  Between,
  IsNull,
} from "typeorm";

@Index(["eventId", "eventType"], { unique: true })
@Entity({ name: "paystack_webhook_events" })
export class PaystackWebhookEventEntity extends BaseEntity {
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
  processedAt: Date;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  static async insertData(data: {
    eventId: string;
    eventType: string;
    payload: Record<string, unknown>;
  }): Promise<PaystackWebhookEventEntity | null> {
    const result = await this.getRepository()
      .createQueryBuilder()
      .insert()
      .into(PaystackWebhookEventEntity)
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
    delayThresholdInMinutes: number = 5,
    maxAgeInDays: number = 7,
  ): Promise<PaystackWebhookEventEntity[]> {
    const cutoff = new Date(Date.now() - delayThresholdInMinutes * 60 * 1000);
    const oldest = new Date(Date.now() - maxAgeInDays * 24 * 60 * 60 * 1000);
    return this.find({
      where: {
        processedAt: IsNull(),
        createdAt: Between(oldest, cutoff),
      },
      order: { createdAt: "DESC" },
      take: 500
    });
  }
}
