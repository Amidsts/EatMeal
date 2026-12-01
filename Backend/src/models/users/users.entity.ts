import { UserRole, UserStatus } from "controllers/users/types_users";
import {
  Entity,
  PrimaryColumn,
  Generated,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
  Check,
} from "typeorm";

@Check(
  "CHK_users_phone_required",
  `"role" = 'SYSTEM' OR "phone_number" IS NOT NULL`,
)
@Check(
  "CHK_users_role_after_role_pending",
  `"status" IN ('EMAIL_UNVERIFIED', 'ROLE_PENDING', 'DEACTIVATED') OR "role" IS NOT NULL`,
)
@Entity({ name: "users" })
export class UserEntity extends BaseEntity {
  @PrimaryColumn({ type: "text" })
  @Generated("uuid")
  id: string;

  @Column({ name: "email", type: "citext", unique: true })
  email: string;

  @Column({ name: "first_name", type: "varchar", length: 80 })
  firstName: string;

  @Column({ name: "last_name", type: "varchar", length: 80 })
  lastName: string;

  @Column({
    name: "phone_number",
    type: "varchar",
    nullable: true,
    unique: true,
  })
  phoneNumber: string;

  @Column({
    name: "role",
    type: "varchar",
    length: 40,
    nullable: true,
  })
  role: UserRole;

  @Column({
    name: "status",
    type: "varchar",
    length: 40,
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
