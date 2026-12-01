import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";
import { GeoPoint } from "models/address/address.types";
import { UserRole, UserStatus } from "controllers/users/types_users";

@Entity({ name: "cook_profiles" })
export class CookProfileEntity extends BaseEntity {
  @PrimaryColumn({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "kitchen_name", type: "varchar", length: 120, nullable: true })
  kitchenName: string;

  @Column({ name: "bio", type: "text", nullable: true })
  bio: string;

  @Column({ name: "cuisine_tags", type: "text", array: true, default: "{}" })
  cuisineTags: string[];

  @Column({ name: "pickup_line1", type: "varchar", length: 160, nullable: true })
  pickupLine1: string;

  @Column({ name: "pickup_area", type: "varchar", length: 80, nullable: true })
  pickupArea: string;

  @Column({ name: "pickup_city", type: "varchar", length: 80, nullable: true })
  pickupCity: string;

  @Column({ name: "pickup_state", type: "varchar", length: 80, nullable: true })
  pickupState: string;

  @Index("IDX_cook_profiles_pickup_location", { spatial: true })
  @Column({
    name: "pickup_location",
    type: "geography",
    spatialFeatureType: "Point",
    srid: 4326,
    nullable: true,
  })
  pickupLocation: GeoPoint;

  @Column({ name: "pickup_instructions", type: "text", nullable: true })
  pickupInstructions: string;

  @Column({ name: "profile_completed_at", type: "timestamptz", nullable: true })
  profileCompletedAt: Date;

  @Column({ name: "verified_at", type: "timestamptz", nullable: true })
  verifiedAt: Date;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @OneToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  static async findNearbyCooks({
    latitude,
    longitude,
    radiusMeters = 5000,
    limit = 5,
  }: {
    latitude: number;
    longitude: number;
    radiusMeters?: number;
    limit?: number;
  }) {
    return this.getRepository()
      .createQueryBuilder("cp")
      .innerJoin(UserEntity, "user", "user.id = cp.user_id")
      .select([
        "cp.user_id AS id",
        "cp.kitchen_name AS kitchen_name",
        "user.first_name AS first_name",
        "user.last_name AS last_name",
        "cp.pickup_area AS area",
        "cp.pickup_city AS city",
        "cp.pickup_state AS state",
        `ST_Distance(cp.pickup_location, ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography) AS distance_meters`,
      ])
      .where(
        `ST_DWithin(cp.pickup_location, ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography, :radius)`,
        { latitude, longitude, radius: radiusMeters },
      )
      .andWhere("user.role = :role", { role: UserRole.COOK })
      .andWhere("user.status = :status", { status: UserStatus.ACTIVE })
      .andWhere(
        `EXISTS (SELECT 1 FROM meals m WHERE m.cook_id = cp.user_id)`,
      )
      .orderBy("distance_meters", "ASC")
      .limit(limit)
      .getRawMany();
  }
}
