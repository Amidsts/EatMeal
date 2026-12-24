import { UserRole, UserStatus } from "controllers/users/types_users";
import {
  Entity,
  PrimaryColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  Check,
  FindOptionsWhere,
  Index,
} from "typeorm";

@Entity({ name: "users" })
@Check(
  "CHK_users_phone_number_required",
  `"phone_number" IS NOT NULL OR "role" IS NOT DISTINCT FROM 'SYSTEM'`,
)
export class UserEntity extends BaseEntity {
  @PrimaryColumn({ type: "text", default: () => "gen_random_uuid()::text" })
  id: string;

  @Index("UQ_users_email", { unique: true, where: '"deactivated_at" IS NULL' })
  @Column({ name: "email", type: "varchar" })
  email: string;

  @Column({ name: "first_name", type: "varchar", length: 80 })
  firstName: string;

  @Column({ name: "last_name", type: "varchar", length: 80 })
  lastName: string;

  @Index("UQ_users_phone_number", {
    unique: true,
    where: '"deactivated_at" IS NULL',
  })
  @Column({
    name: "phone_number",
    type: "varchar",
    nullable: true,
  })
  phoneNumber: string;

  @Column({
    name: "role",
    type: "varchar",
    nullable: true,
  })
  role: UserRole;

  @Column({
    name: "status",
    type: "varchar",
    default: UserStatus.EMAIL_UNVERIFIED,
  })
  status: UserStatus;

  @Column({ name: "email_verified_at", type: "timestamptz", nullable: true })
  emailVerifiedAt: Date;

  @Column({ name: "activated_at", type: "timestamptz", nullable: true })
  activatedAt: Date;

  @Column({ name: "deactivated_at", type: "timestamptz", nullable: true })
  deactivatedAt: Date;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  static async createUser(data: Partial<UserEntity>): Promise<UserEntity> {
    return this.getRepository().save(data);
  }

  static async updateUser(
    criteria: FindOptionsWhere<UserEntity>,
    data: Partial<UserEntity>,
  ): Promise<UserEntity> {
    await this.getRepository().update(criteria, data);
    const user = await this.findOneBy(criteria);

    return user!;
  }
}
