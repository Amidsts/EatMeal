import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";
import { AddressEntity } from "models/address/address.entity";

@Entity({ name: "rider_profiles" })
export class RiderProfileEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Index("UQ_rider_profiles_user", { unique: true })
  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "address_id", type: "uuid", nullable: true })
  addressId: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @OneToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  @ManyToOne(() => AddressEntity, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "address_id" })
  address: AddressEntity;
}
