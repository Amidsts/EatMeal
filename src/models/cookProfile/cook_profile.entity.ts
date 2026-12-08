import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";

@Entity({ name: "cook_profiles" })
export class CookProfileEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "text", unique: true })
  userId: string;

  @Column({
    name: "kitchen_name",
    type: "varchar",
    length: 120,
    nullable: true,
  })
  kitchenName: string;

  @Column({
    name: "kitchen_photo_urls",
    type: "text",
    array: true,
    default: "{}",
  })
  kitchenPhotoUrls: string[];

  @Column({ name: "bio", type: "text", nullable: true })
  bio: string;

  @Column({ name: "cuisine_tags", type: "text", array: true, default: "{}" })
  cuisineTags: string[];

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @OneToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  static async createOrIgnore({
    userId,
  }: {
    userId: string;
  }): Promise<CookProfileEntity> {
    await this.getRepository()
      .createQueryBuilder()
      .insert()
      .into(CookProfileEntity)
      .values({ userId })
      .orIgnore()
      .execute();

    return (await this.findOneBy({ userId }))!;
  }

  // TODO(kyc): repoint to addresses — pickup_* columns moved to addresses (KITCHEN_ADDRESS) via kitchen_address_id
  // static async findNearbyCooks({
  //   latitude,
  //   longitude,
  //   radiusMeters = 5000,
  //   limit = 5,
  // }: {
  //   latitude: number;
  //   longitude: number;
  //   radiusMeters?: number;
  //   limit?: number;
  // }) {
  //   return this.getRepository()
  //     .createQueryBuilder("cp")
  //     .innerJoin(UserEntity, "user", "user.id = cp.user_id")
  //     .select([
  //       "cp.user_id AS id",
  //       "cp.kitchen_name AS kitchen_name",
  //       "user.first_name AS first_name",
  //       "user.last_name AS last_name",
  //       "cp.pickup_area AS area",
  //       "cp.pickup_city AS city",
  //       "cp.pickup_state AS state",
  //       `ST_Distance(cp.pickup_location, ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography) AS distance_meters`,
  //     ])
  //     .where(
  //       `ST_DWithin(cp.pickup_location, ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography, :radius)`,
  //       { latitude, longitude, radius: radiusMeters },
  //     )
  //     .andWhere("user.role = :role", { role: UserRole.COOK })
  //     .andWhere("user.status = :status", { status: UserStatus.ACTIVE })
  //     .andWhere(
  //       `EXISTS (SELECT 1 FROM meals m WHERE m.cook_id = cp.user_id)`,
  //     )
  //     .orderBy("distance_meters", "ASC")
  //     .limit(limit)
  //     .getRawMany();
  // }
}
