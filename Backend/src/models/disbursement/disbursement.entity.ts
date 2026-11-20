import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
  Index,
  In,
  LessThan,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";
import { DisbursementStatus } from "./disbursement.types";

// reference: our idempotency key, stored before Paystack is called.
@Index(["reference"], { unique: true })
@Index(["status", "updatedAt"], {
  where: `"status" IN ('PENDING', 'SENT_FOR_PAYOUT')`,
})
@Entity({ name: "disbursement" })
export class DisbursementEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "reference", type: "varchar" })
  reference: string;

  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "amount", type: "numeric", precision: 100, scale: 6 })
  amount: string;

  @Column({ name: "currency", type: "varchar", length: 3, default: "NGN" })
  currency: string;

  @Column({
    name: "fee",
    type: "numeric",
    precision: 100,
    scale: 6,
    nullable: true,
  })
  fee: string | null;

  @Column({ name: "recipient_code", type: "varchar", nullable: true })
  recipientCode: string | null;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: DisbursementStatus.PENDING,
  })
  status: DisbursementStatus;

  @Column({ name: "provider_transfer_code", type: "varchar", nullable: true })
  providerTransferCode: string | null;

  @Column({ name: "failure_reason", type: "varchar", nullable: true })
  failureReason: string | null;

  @Column({ name: "metadata", type: "jsonb", default: {} })
  metadata: Record<string, unknown>;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  static async getDisbursement(
    criteria: FindOptionsWhere<DisbursementEntity>,
  ): Promise<DisbursementEntity | null> {
    return this.getRepository().findOne({ where: criteria });
  }

  /** Idempotent on reference: returns the existing row on replay. */
  static async insertData(
    data: Partial<DisbursementEntity>,
  ): Promise<{ disbursement: DisbursementEntity; created: boolean }> {
    const inserted = await this.getRepository()
      .createQueryBuilder()
      .insert()
      .into(DisbursementEntity)
      .values(data)
      .orIgnore()
      .execute();

    const disbursement = (await this.getRepository().findOne({
      where: { reference: data.reference },
    }))!;
    return { disbursement, created: !!inserted.identifiers[0]?.id };
  }

  /** Optimistic transition; returns false if another writer moved it first. */
  static async transition(
    id: string,
    from: DisbursementStatus,
    data: Partial<DisbursementEntity>,
  ): Promise<boolean> {
    const result = await this.getRepository().update({ id, status: from }, data);
    return result.affected === 1;
  }

  static async getStuck(
    olderThanMinutes: number,
    take: number = 50,
  ): Promise<DisbursementEntity[]> {
    return this.find({
      where: {
        status: In([
          DisbursementStatus.PENDING,
          DisbursementStatus.SENT_FOR_PAYOUT,
          DisbursementStatus.FAILED,
        ]),
        updatedAt: LessThan(new Date(Date.now() - olderThanMinutes * 60_000)),
      },
      take,
    });
  }

  /** Sum of today's withdrawals that still hold or moved money (not REVERSED). */
  static async getDailyTotal(userId: string): Promise<string> {
    const { sum } = await this.getRepository()
      .createQueryBuilder("disbursement")
      .select("COALESCE(SUM(disbursement.amount), 0)", "sum")
      .where("disbursement.user_id = :userId", { userId })
      .andWhere("disbursement.status != :reversed", {
        reversed: DisbursementStatus.REVERSED,
      })
      .andWhere("disbursement.created_at >= date_trunc('day', now())")
      .getRawOne();

    return String(sum);
  }
}
