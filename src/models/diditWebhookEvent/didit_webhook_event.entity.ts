import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  BaseEntity,
  Index,
  LessThan,
  IsNull,
} from "typeorm";

@Index(["eventId"], { unique: true })
@Entity({ name: "didit_webhook_events" })
export class DiditWebhookEventEntity extends BaseEntity {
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
  }): Promise<DiditWebhookEventEntity | null> {
    const result = await this.getRepository()
      .createQueryBuilder()
      .insert()
      .into(DiditWebhookEventEntity)
      .values(data)
      .orIgnore()
      .execute();

    const insertId = result.identifiers[0]?.id;
    if (!insertId) return null;

    return this.findOne({ where: { id: insertId } });
  }

  static async getStuckEvents(
    delayThresholdInMinutes: number = 5,
  ): Promise<DiditWebhookEventEntity[]> {
    const cutoff = new Date(Date.now() - delayThresholdInMinutes * 60 * 1000);
    return this.find({
      where: { processedAt: IsNull(), createdAt: LessThan(cutoff) },
    });
  }
}
