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

@Entity({ name: "role_application" })
export class RoleApplicationEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "text", unique: true })
  userId: string;

  @Column({ name: "kitchen_name", type: "varchar", length: 255, nullable: true })
  kitchenName: string

  @Column({ name: "plate_number", type: "varchar", length: 20, nullable: true })
  plateNumber: string

  @Column({ name: "metadata", type: "jsonb", nullable: true })
  metadata: Record<string, unknown>

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @OneToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id", referencedColumnName: "id" })
  user: UserEntity;
}
