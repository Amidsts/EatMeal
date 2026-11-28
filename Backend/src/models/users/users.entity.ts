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
} from "typeorm";

@Entity({ name: "users" })
export class UserEntity extends BaseEntity {
  @PrimaryColumn({ type: "text" })
  @Generated("uuid")
  id: string;

  @Column({ name: "email", type: "varchar", length: 255, unique: true })
  email: string;

  @Column({ name: "first_name", type: "varchar", length: 255, nullable: true })
  firstName: string;

  @Column({ name: "last_name", type: "varchar", length: 255, nullable: true })
  lastName: string;

  @Column({ name: "phone", type: "varchar", length: 32, nullable: true })
  phone: string;

  @Column({ name: "role", type: "varchar", length: 50, nullable: true })
  role: UserRole;

  @Column({
    name: "status",
    type: "varchar",
    default: UserStatus.ACTIVE,
  })
  status: UserStatus;

  @Column({ name: "email_verified", type: "boolean", default: false })
  emailVerified: boolean;

  @Column({ name: "avatar", type: "varchar", nullable: true })
  avatar: string;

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
