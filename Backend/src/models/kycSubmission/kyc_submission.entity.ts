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
import { UserEntity } from "models/users/users.entity";
import { VehicleType } from "models/address/address.types";
import { GovernmentIdType, KycStatus } from "./kyc_submission.types";

@Index("IDX_kyc_submissions_open_user", ["userId"], {
  unique: true,
  where: `"status" IN ('PENDING', 'IN_PROGRESS', 'COMPLETED')`,
})
@Entity({ name: "kyc_submissions" })
export class KycSubmissionEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({
    name: "status",
    type: "varchar",
    length: 40,
    default: KycStatus.PENDING,
  })
  status: KycStatus;

  @Column({
    name: "government_id_type",
    type: "varchar",
    length: 40,
    nullable: true,
  })
  governmentIdType: GovernmentIdType;

  @Column({
    name: "government_id_number_encrypted",
    type: "bytea",
    nullable: true,
    select: false,
  })
  governmentIdNumberEncrypted: Buffer;

  @Column({
    name: "government_id_last4",
    type: "char",
    length: 4,
    nullable: true,
  })
  governmentIdLast4: string;

  @Column({ name: "selfie_media_id", type: "uuid", nullable: true })
  selfieMediaId: string;

  @Column({
    name: "kitchen_photo_media_ids",
    type: "uuid",
    array: true,
    default: "{}",
  })
  kitchenPhotoMediaIds: string[];

  @Column({
    name: "pickup_address",
    type: "varchar",
    length: 255,
    nullable: true,
  })
  pickupAddress: string;

  @Column({
    name: "vehicle_type",
    type: "varchar",
    length: 40,
    nullable: true,
  })
  vehicleType: VehicleType;

  @Column({ name: "plate_number", type: "varchar", length: 20, nullable: true })
  plateNumber: string;

  @Column({ name: "submitted_at", type: "timestamptz", nullable: true })
  submittedAt: Date;

  @Column({ name: "reviewed_by", type: "text", nullable: true })
  reviewedBy: string;

  @Column({ name: "rejection_note", type: "text", nullable: true })
  rejectionNote: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  @ManyToOne(() => UserEntity, { nullable: true })
  @JoinColumn({ name: "reviewed_by" })
  reviewer: UserEntity;
}
