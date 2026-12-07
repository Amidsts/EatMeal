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
import { VehicleType } from "models/address/address.types";


@Entity({ name: "vehicle_documents" })
export class VehicleDocumentEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Index("UQ_vehicle_documents_user", { unique: true })
  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({
    name: "vehicle_type",
    type: "varchar",
    length: 40,
    nullable: true,
  })
  vehicleType: VehicleType;

  @Column({ name: "licence_number", type: "varchar", length: 40 })
  licenceNumber: string;

  @Column({ name: "licence_number_token", type: "bytea" })
  licenceNumberToken: Buffer;

  @Column({ name: "licence_front_url", type: "text" })
  licenceFrontUrl: string;

  @Column({ name: "licence_expires_on", type: "date" })
  licenceExpiresOn: string;

  @Column({ name: "plate_number", type: "varchar", length: 20 })
  plateNumber: string;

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
  @JoinColumn({ name: "user_id" })
  user: UserEntity;
}
