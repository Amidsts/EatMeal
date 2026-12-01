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
import { Country } from "utils/types";
import { GeoPoint } from "./address.types";

@Index("IDX_addresses_user_active", ["userId"], { where: `"deleted_at" IS NULL` })
@Entity({ name: "addresses" })
export class AddressEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "label", type: "varchar", length: 40 })
  label: string;

  @Column({ name: "line1", type: "varchar", length: 160 })
  line1: string;

  @Column({ name: "line2", type: "varchar", length: 160, nullable: true })
  line2: string;

  @Column({ name: "area", type: "varchar", length: 80 })
  area: string;

  @Column({ name: "city", type: "varchar", length: 80 })
  city: string;

  @Column({ name: "state", type: "varchar", length: 80 })
  state: string;

  @Column({ name: "country", type: "char", length: 2, default: Country.NG })
  country: Country;

  @Column({ name: "landmark", type: "varchar", length: 160, nullable: true })
  landmark: string;

  @Index("IDX_addresses_location", { spatial: true })
  @Column({
    name: "location",
    type: "geography",
    spatialFeatureType: "Point",
    srid: 4326,
  })
  location: GeoPoint;

  @Column({ name: "contact_phone", type: "varchar", length: 16, nullable: true })
  contactPhone: string;

  @Column({ name: "delivery_instructions", type: "text", nullable: true })
  deliveryInstructions: string;

  @Column({ name: "last_used_at", type: "timestamptz", nullable: true })
  lastUsedAt: Date;

  @Column({ name: "deleted_at", type: "timestamptz", nullable: true })
  deletedAt: Date;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;
}
