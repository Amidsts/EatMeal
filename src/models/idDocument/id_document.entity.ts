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
import { IdDocumentType, KycDocumentStatus, KycProvider } from "models/kyc/kyc.types";

@Entity({ name: "id_documents" })
export class IdDocumentEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Index("UQ_id_documents_user", { unique: true })
  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "doc_type", type: "varchar", length: 40 })
  docType: IdDocumentType;

  @Column({ name: "doc_front_url", type: "text" })
  docFrontUrl: string;

  @Column({ name: "doc_back_url", type: "text", nullable: true })
  docBackUrl: string;

  @Column({ name: "issuing_country", type: "char", length: 2 })
  issuingCountry: string;

  @Column({ name: "issued_on", type: "date", nullable: true })
  issuedOn: string;

  @Column({ name: "expires_on", type: "date", nullable: true })
  expiresOn: string;

  @Column({
    name: "status",
    type: "varchar",
    length: 40,
    default: KycDocumentStatus.PENDING,
  })
  status: KycDocumentStatus;

  @Column({ name: "doc_number", type: "varchar", length: 40 })
  docNumber: string;

  @Column({ name: "doc_number_token", type: "bytea" })
  docNumberToken: Buffer;

  @Column({ name: "provider", type: "varchar", length: 40 })
  provider: KycProvider;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @OneToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;
}
