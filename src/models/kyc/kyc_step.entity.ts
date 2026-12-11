import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  EntityManager,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";
import { KycSteps, KycStepStatus } from "./kyc.types";

@Entity({ name: "kyc_steps" })
@Index("UQ_kyc_steps_owner_step", ["ownerId", "step"], { unique: true })
@Index("UQ_kyc_steps_step_ref", ["step", "stepId"], {
  unique: true,
  where: `"step_id" IS NOT NULL`,
})
export class KycStepEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "owner_id", type: "text" })
  ownerId: string;

  @Column({ name: "step", type: "varchar" })
  step: KycSteps;

  @Column({ name: "step_id", type: "uuid", nullable: true })
  stepId: string

  @Column({
    name: "status",
    type: "varchar",
    default: KycStepStatus.NOT_STARTED,
  })
  status: KycStepStatus;

  @Column({ name: "admin_id", type: "text", nullable: true })
  adminId: string

  @Column({ name: "submitted_at", type: "timestamptz", nullable: true })
  submittedAt: Date

  @Column({ name: "rejection_reason", type: "text", nullable: true })
  rejectionReason: string

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "owner_id" })
  owner: UserEntity;
}
