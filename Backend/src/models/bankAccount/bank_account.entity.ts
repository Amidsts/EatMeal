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
import { Currency } from "utils/types";
import { BankAccountType, BankAccountStatus } from "./bank_account.types";

@Entity({ name: "bank_accounts" })
export class BankAccountEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "account_number", type: "varchar", length: 20 })
  accountNumber: string;

  @Column({ name: "account_name", type: "varchar", length: 255 })
  accountName: string;

  @Column({ name: "bank_name", type: "varchar", length: 255 })
  bankName: string;

  @Column({ name: "bank_code", type: "varchar", length: 20 })
  bankCode: string;

  @Column({ name: "customer_code", type: "varchar", nullable: true })
  customerCode: string | null;

  @Column({ name: "type", type: "varchar", length: 20 })
  type: BankAccountType;

  @Column({ name: "provider", type: "varchar", length: 50 })
  provider: string;

  @Column({ name: "provider_account_reference", type: "varchar", nullable: true })
  providerAccountReference: string | null;

  @Column({ name: "currency", type: "varchar", length: 10, default: "NGN" })
  currency: Currency;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: BankAccountStatus.ACTIVE,
  })
  status: BankAccountStatus;

  // raw provider response(s) captured at creation time — audit/debugging trail
  @Column({ name: "details", type: "jsonb", nullable: true })
  details: Record<string, unknown> | null;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async createBankAccount(
    data: Partial<BankAccountEntity>,
  ): Promise<BankAccountEntity> {
    return this.getRepository().save(data);
  }

  static async getBankAccount(
    criteria: FindOptionsWhere<BankAccountEntity>,
  ): Promise<BankAccountEntity | null> {
    return this.findOne({ where: criteria });
  }
}
