import { ReferenceType } from "models/ledgerEntries/type";
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  Index,
} from "typeorm";

@Index(["referenceType", "referenceId", "status"], { unique: true })
@Entity({ name: "activities" })
export class ActivityEntity extends BaseEntity {
  @PrimaryGeneratedColumn({ type: "bigint" })
  id: string;

  @Column({ name: "reference_type", type: "varchar" })
  referenceType: ReferenceType;

  @Column({ name: "reference_id", type: "uuid" })
  referenceId: string;

  @Column({ name: "status", type: "varchar", nullable: true })
  status: string

  @Column({ name: "metadata", type: "json", default: {} })
  metadata: {}

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async recordActivity(input: {
    referenceType: ReferenceType;
    referenceId: string;
    status?: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.getRepository().insert({
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        status: input?.status, 
        metadata: input.metadata ?? {},
      });
    } catch {
      // best-effort: an activity-log failure must not break the caller.
    }
  }
}
