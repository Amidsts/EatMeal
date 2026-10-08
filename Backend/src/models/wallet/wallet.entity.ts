import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
  Index,
  EntityManager,
} from "typeorm";
import { Currency } from "utils/types";
import { compareMoney } from "utils/money";
import { WalletType, getSystemWalletUserId } from "./wallet.types";

@Index(["userId", "type", "currency"], { unique: true })
@Entity({ name: "wallets" })
export class WalletEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  // real user's uuid for a customer/rider/cook wallet, or a synthetic
  // BASE_NGN/REVENUE_NGN/ESCROW_NGN id for a system-owned wallet
  @Column({ name: "user_id", type: "varchar" })
  userId: string;

  @Column({ name: "type", type: "varchar", length: 50 })
  type: WalletType;

  @Column({
    name: "balance",
    type: "numeric",
    precision: 100,
    scale: 6,
    default: 0,
  })
  balance: string;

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

  // static async getOrCreateSystemWallet(
  //   type: WalletType,
  //   currency: Currency,
  // ): Promise<WalletEntity | null> {
  //   const userId = getSystemWalletUserId(type, currency);
  //   const wallet = await this.getRepository().findOne({
  //     where: { type, userId, currency },
  //   });
  //   if (wallet) return wallet;

  //   await this.getRepository()
  //     .createQueryBuilder()
  //     .insert()
  //     .into(WalletEntity)
  //     .values({ type, userId, balance: "0", currency })
  //     .orIgnore()
  //     .execute();

  //   return this.findOne({ where: { type, userId } });
  // }

  static async getSystemWallet(
    type: WalletType,
    currency: Currency,
  ): Promise<WalletEntity | null> {
    const userId = getSystemWalletUserId(type, currency);
    return this.getRepository().findOne({
      where: { type, userId, currency },
    });
  }

  static async creditBalance(
    manager: EntityManager,
    walletId: string,
    amount: string,
  ): Promise<boolean> {
    if (compareMoney(amount, "0") <= 0) {
      throw new Error(`credit amount must be positive: ${amount}`);
    }

    const result = await manager
      .createQueryBuilder()
      .update(WalletEntity)
      .set({ balance: () => "balance + :amount" })
      .where("id = :walletId", { walletId })
      .setParameter("amount", amount)
      .execute();

    return result.affected === 1;
  }

  static async debitBalance(
    manager: EntityManager,
    walletId: string,
    amount: string,
  ): Promise<boolean> {
    if (compareMoney(amount, "0") <= 0) {
      throw new Error(`debit amount must be positive: ${amount}`);
    }

    const result = await manager
      .createQueryBuilder()
      .update(WalletEntity)
      .set({ balance: () => "balance - :amount" })
      .where("id = :walletId", { walletId })
      .andWhere("balance >= :amount", { amount })
      .execute();

    return result.affected === 1;
  }
}
