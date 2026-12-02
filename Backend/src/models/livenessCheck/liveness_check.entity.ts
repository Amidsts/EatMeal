import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";
import { KycDocumentStatus, KycProvider } from "models/kyc/kyc.types";

@Entity({ name: "liveness_checks" })
export class LivenessCheckEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "face_url", type: "text" })
  faceUrl: string;

  @Index("UQ_liveness_checks_owner", { unique: true })
  @Column({ name: "owner_id", type: "text" })
  ownerId: string;

  @Column({
    name: "status",
    type: "varchar",
    length: 40,
    default: KycDocumentStatus.PENDING,
  })
  status: KycDocumentStatus;

  @Column({ name: "provider", type: "varchar", length: 40 })
  provider: KycProvider;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @OneToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "owner_id" })
  owner: UserEntity;
}
