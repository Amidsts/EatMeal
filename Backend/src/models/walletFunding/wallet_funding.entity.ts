import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
  Index,
  LessThan,
} from "typeorm";
import { Currency, Provider } from "utils/types";
import { WalletFundingStatus, PaymentMethod } from "./wallet_funding.types";

@Index(["providerReference"], { unique: true })
@Entity({ name: "wallet_funding" })
export class WalletFundingEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "wallet_id", type: "uuid" })
  walletId: string 

  @Column({ name: "user_id", type: "uuid" })
  userId: string 

  @Column({ name: "provider", type: "varchar", length: 50 })
  provider: Provider;

  @Column({ name: "provider_reference", type: "varchar" })
  providerReference: string;

  @Column({ name: "payment_method", type: "varchar", length: 20 })
  paymentMethod: PaymentMethod;

  @Column({ name: "amount", type: "numeric", precision: 100, scale: 6 })
  amount: number;

  @Column({ name: "currency", type: "varchar", length: 10 })
  currency: Currency;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: WalletFundingStatus.PENDING,
  })
  status: WalletFundingStatus;

  @Column({ name: "journal_id", type: "uuid", nullable: true })
  journalId: string | null;

  @Column({ name: "provider_metadata", type: "jsonb", nullable: true })
  providerMetadata: Record<string, unknown> | null;

  @Column({ name: "error_message", type: "varchar", nullable: true })
  errorMessage: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async getWalletFunding(
    criteria: FindOptionsWhere<WalletFundingEntity>,
  ): Promise<WalletFundingEntity | null> {
    return this.getRepository().findOne({ where: criteria });
  }

  static async insertIfNotExists(
    data: Partial<WalletFundingEntity>,
  ): Promise<WalletFundingEntity> {
    await this.getRepository()
      .createQueryBuilder()
      .insert()
      .into(WalletFundingEntity)
      .values(data)
      .orIgnore()
      .execute();

    return this.getRepository().findOne({
      where: { providerReference: data.providerReference },
    });
  }

  static async updateWalletFunding(
    criteria: FindOptionsWhere<WalletFundingEntity>,
    data: Partial<WalletFundingEntity>,
  ): Promise<WalletFundingEntity | null> {
    await this.getRepository().update(criteria, data);
    return this.getWalletFunding(criteria);
  }

  /** Card/USSD attempts that were initiated but never confirmed or failed — see the expiry sweep. */
  static async getStuckPending(
    olderThanMinutes: number = 30,
  ): Promise<WalletFundingEntity[]> {
    const cutoff = new Date(Date.now() - olderThanMinutes * 60 * 1000);
    return this.find({
      where: { status: WalletFundingStatus.PENDING, createdAt: LessThan(cutoff) },
    });
  }
}
