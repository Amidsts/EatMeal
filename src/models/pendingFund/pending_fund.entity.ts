import {
  BaseEntity,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  EntityManager,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";
import { Currency } from "utils/types";
import {
  PendingFundReferenceType,
  PendingFundStatus,
} from "./pending_fund.types";

@Index(["referenceType", "referenceId"], { unique: true })
@Index(["userId", "status"])
@Check("CHK_pending_funds_amount_positive", `"amount" > 0`)
@Entity({ name: "pending_funds" })
export class PendingFundEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({
    name: "status",
    type: "varchar",
    length: 40,
    default: PendingFundStatus.PENDING,
  })
  status: PendingFundStatus;

  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "amount", type: "numeric", precision: 100, scale: 6 })
  amount: string;

  @Column({ name: "currency", type: "char", length: 3 })
  currency: Currency;

  @Column({ name: "reference_type", type: "varchar", length: 40 })
  referenceType: PendingFundReferenceType;

  @Column({ name: "reference_id", type: "uuid" })
  referenceId: string;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  static async closePendingFund(
    {
      referenceType,
      referenceId,
      status,
    }: {
      referenceType: PendingFundReferenceType;
      referenceId: string;
      status: PendingFundStatus.RELEASED | PendingFundStatus.CANCELED;
    },
    manager?: EntityManager,
  ): Promise<boolean> {
    const repo = manager
      ? manager.getRepository(PendingFundEntity)
      : this.getRepository();
    const result = await repo.update(
      { referenceType, referenceId, status: PendingFundStatus.PENDING },
      { status },
    );
    return result.affected === 1;
  }
}
