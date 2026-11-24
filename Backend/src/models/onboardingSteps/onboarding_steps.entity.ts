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

export enum OnboardingIntent {
  ORDER = "ORDER",
  COOK = "COOK",
  RIDER = "RIDER",
}

@Entity({ name: "onboarding_steps" })
export class OnboardingStepsEntity extends BaseEntity {
  @PrimaryColumn({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "intent", type: "varchar", length: 20, nullable: true })
  intent: OnboardingIntent

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @OneToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id", referencedColumnName: "id" })
  user: UserEntity;
}
