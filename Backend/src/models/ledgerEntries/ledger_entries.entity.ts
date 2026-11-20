import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  BaseEntity,
  Index,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { AppDataSource } from "models/datasource";
import { RouteError } from "configs/errors";
import { errors } from "utils/errors";
import { compareMoney, negateMoney } from "utils/money";
import { ReferenceType } from "./type";

const POSITIVE_DECIMAL = /^\d+(\.\d{1,6})?$/;
const SYSTEM_USER_PREFIX = "base_";

// TODO(Hameedat): revisit posting uniqueness key — (reference_type, reference_id)
// is not unique per posting (order hold + refund, cook + rider payout pairs,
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

  /**
   * Pre-check used by every posting path to make replays safe: has this
   * user already been credited (or debited) for this reference?
   */
  // TODO(Hameedat): revisit pre-check key — interim key is
  // (reference_type, reference_id, user_id, sign(amount)).
  static async hasEntry({
    referenceType,
    referenceId,
    userId,
    direction,
  }: {
    referenceType: ReferenceType;
    referenceId: string;
    userId?: string;
    direction: "credit" | "debit";
  }): Promise<boolean> {
    return !!(await this.findEntry({
      referenceType,
      referenceId,
      userId,
      direction,
    }));
  }

  /** Same key as hasEntry; userId omitted = any user (single-pair references). */
  static async findEntry({
    referenceType,
    referenceId,
    userId,
    direction,
  }: {
    referenceType: ReferenceType;
    referenceId: string;
    userId?: string;
    direction: "credit" | "debit";
  }): Promise<LedgerEntriesEntity | null> {
    const query = this.getRepository()
      .createQueryBuilder("entry")
      .where("entry.reference_type = :referenceType", { referenceType })
      .andWhere("entry.reference_id = :referenceId", { referenceId })
      .andWhere(
        direction === "credit" ? "entry.amount > 0" : "entry.amount < 0",
      );
    if (userId) query.andWhere("entry.user_id = :userId", { userId });

    return query.getOne();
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
   */
  static async writeDoubleLedgerEntries({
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
  }): Promise<{ posted: boolean; entries: LedgerEntriesEntity[] }> {
    if (!POSITIVE_DECIMAL.test(amount) || compareMoney(amount, "0") <= 0) {
      throw new Error(`invalid ledger amount: ${amount}`);
    }
    if (senderId === recipientId) {
      throw new Error(`ledger sender and recipient are the same: ${senderId}`);
    }

    return AppDataSource.transaction(async (manager) => {
      // Lock order is deterministic (user_id, currency) so A→B and B→A
      // postings can't deadlock, base_ngn included.
      const userIds = [senderId, recipientId].sort();

      // ledger_entries FK to account_balances is checked before the balance
      // trigger runs, so the rows must exist first.
      for (const userId of userIds) {
        await manager.query(
          `INSERT INTO account_balances (user_id, currency) VALUES ($1, $2)
           ON CONFLICT (user_id, currency) DO NOTHING`,
          [userId, currency],
        );
      }

      const locked: { user_id: string; balance: string }[] =
        await manager.query(
          `SELECT user_id, balance FROM account_balances
           WHERE user_id = ANY($1::text[]) AND currency = $2
           ORDER BY user_id, currency FOR UPDATE`,
          [userIds, currency],
        );

      const existing = await manager.getRepository(LedgerEntriesEntity).find({
        where: { referenceType, referenceId, userId: recipientId, currency },
      });
      const existingCredit = existing.filter(
        (entry) => compareMoney(entry.amount, "0") > 0,
      );
      if (existingCredit.length) {
        const existingDebit = await manager
          .getRepository(LedgerEntriesEntity)
          .find({
            where: { referenceType, referenceId, userId: senderId, currency },
          });
        return {
          posted: false,
          entries: [
            ...existingCredit,
            ...existingDebit.filter(
              (entry) => compareMoney(entry.amount, "0") < 0,
            ),
          ],
        };
      }

      const sender = locked.find((row) => row.user_id === senderId);
      if (
        !senderId.startsWith(SYSTEM_USER_PREFIX) &&
        compareMoney(sender?.balance ?? "0", amount) < 0
      ) {
        throw new RouteError(errors.INSUFFICIENT_WALLET_BALANCE, 400);
      }

      const entries = await manager.getRepository(LedgerEntriesEntity).save([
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

      return { posted: true, entries };
    });
  }
}
