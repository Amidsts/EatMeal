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
import { WalletType } from "./wallet.types";

@Index(["userId", "type"], { unique: true })
@Entity({ name: "wallets" })
export class WalletEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "uuid" })
  userId: string;

  @Column({ name: "type", type: "varchar", length: 50 })
  type: WalletType;

  @Column({ name: "balance", type: "float", default: 0 })
  balance: number;

  @Column({ name: "currency", type: "varchar", length: 10 })
  currency: Currency;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async createWallet(
    data: Partial<WalletEntity>,
  ): Promise<WalletEntity> {
    return this.getRepository().save(data);
  }

  static async getWallet(
    criteria: FindOptionsWhere<WalletEntity>,
  ): Promise<WalletEntity | null> {
    return this.findOne({ where: criteria });
  }
}
