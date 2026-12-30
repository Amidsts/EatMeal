import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { BankAccountEntity } from "models/bankAccounts/bank_accounts.entity";
import { UserEntity } from "models/users/users.entity";
import { LinkedAccountType } from "./linked_accounts.types";

@Index(["userId", "bankAccountId"], { unique: true })
@Entity({ name: "linked_accounts" })
export class LinkedAccountEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Index("IDX_linked_accounts_bank_account")
  @Column({ name: "bank_account_id", type: "uuid" })
  bankAccountId: string;

  @Index("IDX_linked_accounts_user")
  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "type", type: "varchar", length: 40 })
  type: LinkedAccountType;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => BankAccountEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "bank_account_id" })
  bankAccount: BankAccountEntity;

  @ManyToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;
}
