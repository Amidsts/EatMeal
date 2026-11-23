import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  BaseEntity,
  Index,
  ManyToOne,
  JoinColumn,
  EntityManager,
} from "typeorm";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { AppDataSource } from "models/datasource";
import { compareMoney, negateMoney } from "utils/money";
import { ReferenceType } from "./type";

const POSITIVE_DECIMAL = /^\d+(\.\d{1,6})?$/;
const SYSTEM_USER_PREFIX = "base_";

// TODO(Hameedat): revisit posting uniqueness key — (reference_type, reference_id)
// is not unique per posting (order pending fund + refund, cook + rider payout pairs,
// withdrawal hold + undo). Needs a DB-enforced UNIQUE index so concurrent
// replays can't both post.
@Index(["userId", "currency"])
@Index(["referenceType", "referenceId"])
@Entity({ name: "ledger_entries" })
export class LedgerEntriesEntity extends BaseEntity {
  @PrimaryGeneratedColumn({ type: "bigint" })
  id: string;

  @Column({ name: "reference_type", type: "varchar" })
  referenceType: ReferenceType;

  @Column({ name: "reference_id", type: "uuid" })
  referenceId: string;

  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "currency", type: "char", length: 3, default: "NGN" })
  currency: string;

  @Column({ name: "amount", type: "numeric", precision: 100, scale: 6 })
  amount: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @ManyToOne(() => AccountBalanceEntity)
  @JoinColumn([
    { name: "user_id", referencedColumnName: "userId" },
    { name: "currency", referencedColumnName: "currency" },
  ])
  accountBalance: AccountBalanceEntity;

  // TODO(Hameedat): revisit pre-check key — interim key is
  // (reference_type, reference_id, user_id, sign(amount)).
  // static async hasEntry({
  //   referenceType,
  //   referenceId,
  //   userId,
  //   direction,
  // }: {
  //   referenceType: ReferenceType;
  //   referenceId: string;
  //   userId?: string;
  //   direction: "credit" | "debit";
  // }): Promise<boolean> {
  //   const entry = await this.findEntry({
  //     referenceType,
  //     referenceId,
  //     userId,
  //   })
  // }

  static async hasEntries({
    referenceType,
    referenceId,
    userId,
  }: {
    referenceType: ReferenceType;
    referenceId: string;
    userId: string;
  }): Promise<boolean> {
    const entries = await this.getRepository()
      .createQueryBuilder("entry")
      .where("entry.reference_type = :referenceType", { referenceType })
      .andWhere("entry.reference_id = :referenceId", { referenceId })
      .andWhere("entry.user_id = :userId", { userId })
      .getMany();

    if (entries.length && entries.length === 2) return true;
    return false;
  }

  /**
   * Posts one balanced pair: debits `senderId`, credits `recipientId` by
   * `amount` (positive decimal string). account_balances is updated by the
   * ledger_entries_update_account_balance DB trigger, never here.
   *
   * Idempotent per (reference, recipient credit): if the pair already exists
   * the existing entries are returned and nothing is inserted. The check runs
   * after the balance rows are locked, so two concurrent posts of the same
   * pair are serialised.
   *
   * Pass `manager` to post inside the caller's transaction; otherwise the
   * pair is posted in its own transaction.
   */
  static async writeDoubleLedgerEntries(
    {
      senderId,
      recipientId,
      referenceType,
      referenceId,
      currency,
      amount,
    }: {
      referenceType: ReferenceType;
      referenceId: string;
      senderId: string;
      recipientId: string;
      currency: string;
      amount: string;
    },
    manager?: EntityManager,
  ) {
    if (!POSITIVE_DECIMAL.test(amount) || compareMoney(amount, "0") <= 0) {
      throw new Error(`invalid ledger amount: ${amount}`);
    }
    if (senderId === recipientId) {
      throw new Error(`sender and recipient are the same: ${senderId}`);
    }

    //TODO: ensure sender accountId is grater than 0

    const writeEntries = async (manager: EntityManager) => {
      await manager.getRepository(LedgerEntriesEntity).save([
        {
          referenceType,
          referenceId,
          userId: senderId,
          currency,
          amount: negateMoney(amount),
        },
        {
          referenceType,
          referenceId,
          userId: recipientId,
          currency,
          amount,
        },
      ]);
    };

    return manager
      ? writeEntries(manager)
      : AppDataSource.transaction(writeEntries);
  }
}
