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
}
