import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  EntityManager,
} from "typeorm";

// immutable double entry lines, WRITE and READ only
@Entity({ name: "ledger" })
export class LedgerEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "wallet_id", type: "uuid" })
  walletId: string;

  @Column({ name: "journal_id", type: "uuid" })
  journalId: string;

  // signed: positive for a credit leg, negative for a debit leg
  @Column({ name: "amount", type: "numeric", precision: 100, scale: 6 })
  amount: number;

  @Column({ name: "reference_id", type: "varchar" })
  referenceId: string;

  @Column({ name: "reason", type: "varchar", length: 100 })
  reason: string;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async createLedgerEntries(
    manager: EntityManager,
    entries: Partial<LedgerEntity>[],
  ): Promise<LedgerEntity[]> {
    return manager.getRepository(LedgerEntity).save(entries);
  }

  static async getEntriesByReference(
    referenceId: string,
  ): Promise<LedgerEntity[]> {
    return this.getRepository().find({ where: { referenceId } });
  }

  /** Source of truth for a wallet's balance — what wallets.balance is a cache of. */
  static async getWalletBalance(walletId: string): Promise<number> {
    const { sum } = await this.getRepository()
      .createQueryBuilder("ledger")
      .select("SUM(ledger.amount)", "sum")
      .where("ledger.wallet_id = :walletId", { walletId })
      .getRawOne();

    return Number(sum) || 0;
  }
}
