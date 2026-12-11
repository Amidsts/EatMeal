import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { KycProvider } from "models/kyc/kyc.types";
import { IdentitySessionMetadata } from "controllers/identityProviders/types_identityProviders";

@Entity({ name: "liveness_checks" })
export class LivenessCheckEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Index("UQ_liveness_checks_user", { unique: true })
  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "metadata", type: "jsonb", nullable: true })
  metadata: IdentitySessionMetadata

  @Index("UQ_liveness_checks_provider_session", { unique: true })
  @Column({ name: "provider_session_id", type: "varchar" })
  providerSessionId: string;

  @Column({ name: "provider_status", type: "varchar" })
  providerStatus: string;

  @Column({ name: "last_event_at", type: "timestamptz", nullable: true })
  lastEventAt: Date

  @Column({ name: "face_url", type: "text", nullable: true })
  faceUrl: string

  @Column({ name: "score", type: "double precision", nullable: true })
  score: number

  @Column({ name: "provider", type: "varchar", length: 40 })
  provider: KycProvider;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}
