import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
  Index,
} from "typeorm";
import {
  PendingFundReferenceType,
  PendingFundStatus,
} from "./pending_fund.types";

// Money held inside the platform that isn't (yet) in a real balance: an order
// hold (escrow) or an unmatched wallet funding parked for ops.
// reference_id is polymorphic (order or wallet_funding) so it has no FK.
@Index(["referenceType", "referenceId"], { unique: true })
@Index(["referenceType", "status", "createdAt"], {
  where: `"status" = 'pending'`,
})
@Entity({ name: "pending_funds" })
export class PendingFundEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: PendingFundStatus.PENDING,
  })
  status: PendingFundStatus;

  @Column({ name: "amount", type: "numeric", precision: 100, scale: 6 })
  amount: string;

  @Column({ name: "currency", type: "varchar", length: 3, default: "NGN" })
  currency: string;

  @Column({ name: "reference_type", type: "varchar", length: 20 })
  referenceType: PendingFundReferenceType;

  @Column({ name: "reference_id", type: "uuid" })
  referenceId: string;

  @Column({ name: "metadata", type: "jsonb", default: {} })
  metadata: Record<string, unknown>;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async getPendingFund(
    criteria: FindOptionsWhere<PendingFundEntity>,
  ): Promise<PendingFundEntity | null> {
    return this.getRepository().findOne({ where: criteria });
  }

  /** Idempotent on (reference_type, reference_id): returns the existing row on replay. */
  static async insertData(
    data: Partial<PendingFundEntity>,
  ): Promise<PendingFundEntity> {
    await this.getRepository()
      .createQueryBuilder()
      .insert()
      .into(PendingFundEntity)
      .values(data)
      .orIgnore()
      .execute();

    return (await this.getRepository().findOne({
      where: {
        referenceType: data.referenceType,
        referenceId: data.referenceId,
      },
    }))!;
  }

  /** Conditional transition; returns false if the row was not in `from`. */
  static async transition(
    id: string,
    from: PendingFundStatus,
    to: PendingFundStatus,
    metadata?: Record<string, unknown>,
  ): Promise<boolean> {
    const result = await this.getRepository().update(
      { id, status: from },
      { status: to, ...(metadata ? { metadata } : {}) },
    );
    return result.affected === 1;
  }
}
