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
import { ReferenceType } from "./type";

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
  }): Promise<LedgerEntriesEntity[]> {
    return AppDataSource.transaction(async (manager) => {
      return manager.getRepository(LedgerEntriesEntity).save([
        {
          referenceType,
          referenceId,
          userId: recipientId,
          currency,
          amount,
        },
        {
          referenceType,
          referenceId,
          userId: senderId,
          currency,
          amount: `-${amount}`,
        },
      ]);
    });
  }
}
