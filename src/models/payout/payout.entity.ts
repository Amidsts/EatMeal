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
import { JournalEntity } from "models/journals/journal.entity";
import { LinkedAccountEntity } from "models/linkedAccounts/linked_accounts.entity";
import { UserEntity } from "models/users/users.entity";
import { Provider } from "utils/types";
import { TransferQuoteEntity } from "models/transferQuotes/transfer_quote.entity";
import { InternalError } from "configs/errors";
import { TransferEntity } from "models/transfers/transfer.entity";
import { TransferStatus } from "models/transfers/transfer.types";
import { errors } from "utils/errors";
import { PayoutStatus } from "./payout.types";

@Index(["status", "updatedAt"], {
  where: `"status" IN ('PENDING', 'SENT_FOR_PAYOUT')`,
})
@Entity({ name: "payout" })
export class Payouts extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "provider", type: "varchar", length: 50 })
  provider: Provider;

  @Column({ name: "transfer_id", type: "uuid", unique: true })
  transferId: string;

  @Column({
    name: "transfer_quote_id",
    type: "uuid",
    nullable: true,
    unique: true,
  })
  transferQuoteId: string | null;

  @Column({ name: "journal_id", type: "uuid", nullable: true })
  journalId: string | null;

  @Column({ name: "linked_account_id", type: "uuid" })
  linkedAccountId: string;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: PayoutStatus.PENDING,
  })
  status: PayoutStatus;

  @Column({ name: "provider_transfer_id", type: "varchar", nullable: true })
  providerTransferId: string;

  @Column({ name: "error_message", type: "varchar", nullable: true })
  errorMessage: string;

  @Column({ name: "metadata", type: "jsonb", default: {} })
  metadata: {};

  @Column({ name: "reverse_transfer_id", type: "uuid", nullable: true })
  reverseTransferId: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  @ManyToOne(() => JournalEntity)
  @JoinColumn({ name: "journal_id" })
  journal: JournalEntity;

  @ManyToOne(() => LinkedAccountEntity)
  @JoinColumn({ name: "linked_account_id" })
  linkedAccount: LinkedAccountEntity;

  @ManyToOne(() => TransferQuoteEntity)
  @JoinColumn({ name: "transfer_quote_id" })
  transferQuote: TransferQuoteEntity;

  static async getPayout(
    criteria: FindOptionsWhere<Payouts>,
  ): Promise<Payouts | null> {
    return this.getRepository().findOne({ where: criteria });
  }

  static async insertData(data: Partial<Payouts>): Promise<Payouts> {
    let payout: Payouts | null;
    try {
      payout = await this.getRepository().save(this.create(data));
    } catch (error: any) {
      if (error?.code !== "23505") throw error;

      payout = await this.getRepository().findOne({
        where: { transferId: data.transferId },
      });
      if (!payout) throw error;

      if (payout.status === PayoutStatus.SETTLED) {
        const transfer = await TransferEntity.findOneByOrFail({
          id: payout.transferId,
        });
        if (transfer.status !== TransferStatus.SETTLED) {
          throw new InternalError(
            errors.TRANSFER_INVARIANT_VIOLATION(
              `payout ${payout.id} is SETTLED but transfer ${transfer.id} is ${transfer.status}`,
            ),
          );
        }
      }
    }

    await TransferEntity.update(
      { id: payout.transferId },
      { referenceId: payout.id },
    );
    return payout;
  }

  static async getStuck(
    olderThanMinutes: number,
    take: number = 50,
  ): Promise<Payouts[]> {
    return this.find({
      where: {
        status: In([PayoutStatus.PROCESSING, PayoutStatus.SENT_FOR_PAYOUT]),
        updatedAt: LessThan(new Date(Date.now() - olderThanMinutes * 60_000)),
      },
      take,
    });
  }

  static async getDailyTotal(userId: string): Promise<string> {
    const { sum } = await this.getRepository()
      .createQueryBuilder("payout")
      .innerJoin("transfers", "transfer", "transfer.id = payout.transfer_id")
      .select("COALESCE(SUM(transfer.origin_amount), 0)", "sum")
      .where("payout.user_id = :userId", { userId })
      .andWhere("transfer.status = :settled", {
        settled: TransferStatus.SETTLED,
      })
      .andWhere("payout.created_at >= date_trunc('day', now())")
      .getRawOne();

    return String(sum);
  }
}
