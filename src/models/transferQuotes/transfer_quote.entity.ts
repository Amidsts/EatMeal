import {
  BaseEntity,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { LinkedAccountEntity } from "models/linkedAccounts/linked_accounts.entity";
import { UserEntity } from "models/users/users.entity";
import { Currency } from "utils/types";

@Entity({ name: "transfer_quotes" })
@Check(
  "CHK_transfer_quotes_same_amount",
  `"origin_amount" = "destination_amount"`,
)
@Check(
  "CHK_transfer_quotes_sender_not_recipient",
  `"sender_id" <> "recipient_id"`,
)
export class TransferQuoteEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "origin_amount", type: "numeric", precision: 100, scale: 6 })
  originAmount: string;

  @Column({ name: "currency", type: "char", length: 3 })
  currency: Currency;

  @Column({
    name: "destination_amount",
    type: "numeric",
    precision: 100,
    scale: 6,
  })
  destinationAmount: string;


  @Column({ name: "sender_id", type: "text" })
  senderId: string;

  @Column({ name: "recipient_id", type: "text" })
  recipientId: string;

  @Column({ name: "linked_account_id", type: "uuid" })
  linkedAccountId: string;

  @Column({ name: "transfer_id", type: "uuid", nullable: true, unique: true })
  transferId: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "sender_id" })
  sender: UserEntity;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "recipient_id" })
  recipient: UserEntity;

  @ManyToOne(() => LinkedAccountEntity)
  @JoinColumn({ name: "linked_account_id" })
  linkedAccount: LinkedAccountEntity;
}
