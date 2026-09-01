import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
  EntityManager,
} from "typeorm";
import { EventType } from "./journal.types";

// one row per business event. responsible for grouping ledger enteries
@Entity({ name: "journals" })
export class JournalEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "event_type", type: "varchar", length: 50 })
  eventType: EventType;

  @Column({ name: "event_id", type: "uuid" })
  eventId: string;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async createJournal(
    manager: EntityManager,
    data: Partial<JournalEntity>,
  ): Promise<JournalEntity> {
    return manager.getRepository(JournalEntity).save(data);
  }

  static async getJournal(
    criteria: FindOptionsWhere<JournalEntity>,
  ): Promise<JournalEntity | null> {
    return this.getRepository().findOne({ where: criteria });
  }
}
