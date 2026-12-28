import {
  BaseEntity,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { JournalEntity } from "models/journals/journal.entity";
import { LinkedAccountEntity } from "models/linkedAccounts/linked_accounts.entity";
import { TransferQuoteEntity } from "models/transferQuotes/transfer_quote.entity";
import { UserEntity } from "models/users/users.entity";
import { Currency } from "utils/types";
import {
  MoneyReferenceType,
  TransferStatus,
  TransferType,
} from "./transfer.types";

@Entity({ name: "transfers" })
@Check(
  "CHK_transfers_amount_positive",
  `"origin_amount" > 0 AND "destination_amount" > 0`,
)
@Check(
  "CHK_transfers_same_currency_same_amount",
  `"origin_currency" <> "destination_currency" OR "origin_amount" = "destination_amount"`,
)
@Check("CHK_transfers_sender_not_recipient", `"sender_id" <> "recipient_id"`)
@Check(
  "CHK_transfers_settled_has_journal",
  `("status" = 'SETTLED') = ("journal_id" IS NOT NULL)`,
)
@Check(
  "CHK_transfers_settled_has_recipient",
  `"status" <> 'SETTLED' OR "recipient_id" IS NOT NULL`,
)
@Index("UQ_transfers_reference_type", ["referenceType", "referenceId", "type"], {
  unique: true,
  where: `"type" <> 'REVERSAL'`,
})
@Index("IDX_transfers_reference", ["referenceType", "referenceId"])
@Index("IDX_transfers_sender_created_at", ["senderId", "createdAt"])
@Index("IDX_transfers_recipient_created_at", ["recipientId", "createdAt"])
@Index("IDX_transfers_status_updated_at", ["status", "updatedAt"])
export class TransferEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "type", type: "varchar", length: 40 })
  type: TransferType;

  @Column({
    name: "status",
    type: "varchar",
    length: 40,
    default: TransferStatus.PENDING,
  })
  status: TransferStatus;

  @Column({ name: "origin_amount", type: "numeric", precision: 100, scale: 6 })
  originAmount: string;

  @Column({ name: "origin_currency", type: "char", length: 3 })
  originCurrency: Currency;

  @Column({
    name: "destination_amount",
    type: "numeric",
    precision: 100,
    scale: 6,
  })
  destinationAmount: string;

  @Column({ name: "destination_currency", type: "char", length: 3 })
  destinationCurrency: Currency;

  @Column({ name: "sender_id", type: "text" })
  senderId: string;

  @Column({ name: "recipient_id", type: "text" })
  recipientId: string

  @Column({ name: "reference_type", type: "varchar", length: 40 })
  referenceType: MoneyReferenceType;

  @Column({ name: "reference_id", type: "uuid", nullable: true })
  referenceId: string | null;

  @Column({ name: "journal_id", type: "uuid", nullable: true })
  journalId: string | null;

  @Column({ name: "linked_account_id", type: "uuid" })
  linkedAccountId: string

  @Column({
    name: "transfer_quote_id",
    type: "uuid",
    nullable: true,
    unique: true,
  })
  transferQuoteId: string | null;

  @Column({ name: "admin_id", type: "text", nullable: true })
  adminId: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "sender_id" })
  sender: UserEntity;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "recipient_id" })
  recipient: UserEntity;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "admin_id" })
  admin: UserEntity;

  @OneToOne(() => JournalEntity)
  @JoinColumn({ name: "journal_id" })
  journal: JournalEntity;

  @ManyToOne(() => LinkedAccountEntity)
  @JoinColumn({ name: "linked_account_id" })
  linkedAccount: LinkedAccountEntity;

  @ManyToOne(() => TransferQuoteEntity)
  @JoinColumn({ name: "transfer_quote_id" })
  transferQuote: TransferQuoteEntity;

  static async failTransfer(id: string): Promise<boolean> {
    const result = await this.update(
      { id },
      { status: TransferStatus.FAILED },
    );
    return result.affected === 1;
  }
}
