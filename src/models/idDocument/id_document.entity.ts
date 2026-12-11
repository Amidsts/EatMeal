import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { IdDocumentType, KycProvider, KycStepStatus } from "models/kyc/kyc.types";
import { UserEntity } from "models/users/users.entity";
import { IdentitySessionMetadata } from "controllers/identityProviders/types_identityProviders";
import { Country } from "utils/types";

@Entity({ name: "id_documents" })
export class IdDocumentEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Index("IDX_id_documents_user")
  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "metadata", type: "jsonb", nullable: true })
  metadata: IdentitySessionMetadata

  @Index("UQ_id_documents_provider_session", { unique: true })
  @Column({ name: "provider_session_id", type: "varchar" })
  providerSessionId: string;

  @Column({ name: "provider_status", type: "varchar" })
  providerStatus: KycStepStatus;

  @Column({ name: "last_event_at", type: "timestamptz", nullable: true })
  lastEventAt: Date

  @Column({ name: "doc_type", type: "varchar" })
  docType: IdDocumentType;

  @Column({ name: "doc_front_url", type: "text", nullable: true })
  docFrontUrl: string

  @Column({ name: "doc_back_url", type: "text", nullable: true })
  docBackUrl: string

  @Column({ name: "portrait_url", type: "text", nullable: true })
  portraitUrl: string

  @Column({ name: "issuing_country", type: "char", nullable: true })
  issuingCountry: Country

  @Column({ name: "issued_on", type: "timestamptz", nullable: true })
  issuedOn: Date

  @Column({ name: "expires_on", type: "timestamptz", nullable: true })
  expiresOn: Date

  @Column({ name: "doc_number", type: "varchar", nullable: true })
  docNumber: string

  @Column({ name: "doc_number_token", type: "bytea", nullable: true })
  docNumberToken: Buffer

  @Column({ name: "provider", type: "varchar" })
  provider: KycProvider;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;
}
