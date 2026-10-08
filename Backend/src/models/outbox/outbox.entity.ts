import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  BaseEntity,
  Index,
  EntityManager,
  FindOptionsWhere,
  QueryDeepPartialEntity,
  UpdateResult,
} from "typeorm";
import { OutboxEventType, OutboxStatus } from "./outbox.types";

@Index("idx_outbox_pending", ["status"], {
  where: `"status" = 'PENDING'`,
})
@Entity({ name: "outbox" })
export class OutboxEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "event_type", type: "varchar", length: 50 })
  eventType: OutboxEventType;

  @Column({ name: "payload", type: "jsonb" })
  payload: Record<string, unknown>;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: OutboxStatus.PUBLISHED,
  })
  status: OutboxStatus;

  @Column({
    name: "published_at",
    type: "timestamp with time zone",
    nullable: true,
  })
  publishedAt: Date | null;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;
}
