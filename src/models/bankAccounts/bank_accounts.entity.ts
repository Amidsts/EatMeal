import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  FindOptionsWhere,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

@Index(["accountNumber", "bankCode"], { unique: true })
@Entity({ name: "bank_accounts" })
export class BankAccountEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "bank_code", type: "varchar", length: 20 })
  bankCode: string;

  @Column({ name: "bank_name", type: "varchar", length: 255 })
  bankName: string;

  @Column({ name: "account_number", type: "varchar", length: 20 })
  accountNumber: string;

  @Column({ name: "account_name", type: "varchar", length: 255 })
  accountName: string;

  @Column({ name: "recipient_code", type: "varchar", length: 100 })
  recipientCode: string;

  @Column({ name: "is_active", type: "boolean", default: true })
  isActive: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  static async getBankAccount(
    criteria: FindOptionsWhere<BankAccountEntity>,
  ): Promise<BankAccountEntity | null> {
    return this.findOne({ where: criteria });
  }
}
