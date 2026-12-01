import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";

@Entity({ name: "customer_profiles" })
export class CustomerProfileEntity extends BaseEntity {
  @PrimaryColumn({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "dietary_preferences", type: "text", array: true, default: "{}" })
  dietaryPreferences: string[];

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @OneToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;
}
