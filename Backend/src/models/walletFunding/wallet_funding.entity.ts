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

  @Column({ name: "user_id", type: "text", nullable: true })
  userId: string

  @Column({ name: "provider", type: "varchar", length: 50 })
  provider: Provider;

  @Column({ name: "provider_reference", type: "varchar", nullable: true })
  providerReference: string;

  @Column({ name: "payment_method", type: "varchar", length: 20 })
  paymentMethod: PaymentMethod;

  @Column({ name: "amount", type: "numeric", precision: 100, scale: 6 })
  amount: string;

  @Column({ name: "currency", type: "varchar", length: 10 })
  currency: Currency;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: WalletFundingStatus.PENDING,
  })
  status: WalletFundingStatus;

  // @Column({ name: "journal_id", type: "uuid", nullable: true })
  // journalId: string | null;

  @Column({ name: "provider_metadata", type: "jsonb", nullable: true })
  providerMetadata: {};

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

  static async insertData(
    data: Partial<WalletFundingEntity>,
  ): Promise<WalletFundingEntity | null> {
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

  /** Rows a crashed/failed funding flow left behind, for the sweeper. */
  static async getStuck(
    olderThanMinutes: number,
    take: number = 50,
  ): Promise<WalletFundingEntity[]> {
    return this.find({
      where: [
        {
          status: WalletFundingStatus.PROCESSING,
          updatedAt: LessThan(new Date(Date.now() - olderThanMinutes * 60_000)),
        },
        { status: WalletFundingStatus.POSTED },
      ],
      take,
    });
  }

  static async updateWalletFunding(
    criteria: FindOptionsWhere<WalletFundingEntity>,
    data: Partial<WalletFundingEntity>,
  ): Promise<boolean> {
    const result = await this.getRepository().update(criteria, data);
    return result.affected === 1;
  }
}
