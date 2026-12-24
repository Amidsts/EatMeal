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
} from "typeorm";
import { JournalEntity } from "models/journals/journal.entity";
import { TransferEntity } from "models/transfers/transfer.entity";
import { UserEntity } from "models/users/users.entity";
import { negateValue } from "utils/money";
import { Currency } from "utils/types";

@Index(["journalId"])
@Index(["userId", "currency"])
@Check("CHK_ledger_entries_amount_not_zero", `"amount" <> 0`)
@Entity({ name: "ledger_entries" })
export class LedgerEntriesEntity extends BaseEntity {
  @PrimaryGeneratedColumn({ type: "bigint" })
  id: string;

  @Column({ name: "journal_id", type: "uuid" })
  journalId: string;

  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "currency", type: "char", length: 3, default: Currency.NGN })
  currency: Currency;

  @Column({ name: "amount", type: "numeric", precision: 100, scale: 6 })
  amount: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @ManyToOne(() => JournalEntity)
  @JoinColumn({ name: "journal_id" })
  journal: JournalEntity;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  static async writeLedgerEntries(
    transfer: TransferEntity,
    journalId: string,
    manager: EntityManager,
  ): Promise<void> {
    await manager.getRepository(LedgerEntriesEntity).insert([
      {
        journalId,
        userId: transfer.senderId,
        currency: transfer.originCurrency,
        amount: negateValue(transfer.originAmount),
      },
      {
        journalId,
        userId: transfer.recipientId,
        currency: transfer.destinationCurrency,
        amount: transfer.destinationAmount,
      },
    ]);
  }
}
