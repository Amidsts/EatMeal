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
import { AddressType } from "./address.types";

@Entity({ name: "addresses" })
@Index("UQ_addresses_user_kyc", ["userId"], {
  unique: true,
  where: `"type" IN ('KITCHEN_ADDRESS', 'HOME_ADDRESS')`,
})
export class AddressEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Index("IDX_addresses_user")
  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "type", type: "varchar", length: 40 })
  type: AddressType;

  @Column({ name: "street", type: "varchar", length: 160 })
  street: string;

  @Column({ name: "city", type: "varchar", length: 80 })
  city: string;

  @Column({ name: "state", type: "varchar", length: 80 })
  state: string;

  @Column({ name: "country", type: "varchar", length: 80 })
  country: string;

  @Column({ name: "latitude", type: "double precision" })
  latitude: number;

  @Column({ name: "longitude", type: "double precision" })
  longitude: number;

  @Column({ name: "formatted_address", type: "text" })
  formattedAddress: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;
}
