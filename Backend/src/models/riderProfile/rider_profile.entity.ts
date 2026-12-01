import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";
import { VehicleType } from "models/address/address.types";

@Entity({ name: "rider_profiles" })
export class RiderProfileEntity extends BaseEntity {
  @PrimaryColumn({ name: "user_id", type: "text" })
  userId: string;

  @Column({
    name: "vehicle_type",
    type: "varchar",
    length: 40,
    nullable: true,
  })
  vehicleType: VehicleType;

  @Column({ name: "plate_number", type: "varchar", length: 20, nullable: true })
  plateNumber: string;

  @Column({ name: "service_city", type: "varchar", length: 80, nullable: true })
  serviceCity: string;

  @Column({ name: "profile_completed_at", type: "timestamptz", nullable: true })
  profileCompletedAt: Date;

  @Column({ name: "verified_at", type: "timestamptz", nullable: true })
  verifiedAt: Date;

  @Column({ name: "last_online_at", type: "timestamptz", nullable: true })
  lastOnlineAt: Date;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @OneToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;
}
