import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
} from "typeorm";
import { JournalEntity } from "models/journals/journal.entity";
import { TransferEntity } from "models/transfers/transfer.entity";
import { Provider } from "utils/types";
import { WalletFundingStatus, PaymentMethod } from "./wallet_funding.types";

@Index(["providerReference"], { unique: true })
@Entity({ name: "wallet_funding" })
export class WalletFundingEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "text", nullable: true })
  userId: string;

  @Column({ name: "provider", type: "varchar", length: 50 })
  provider: Provider;

  @Column({ name: "provider_reference", type: "varchar", nullable: true })
  providerReference: string;

  @Column({ name: "payment_method", type: "varchar", length: 20 })
  paymentMethod: PaymentMethod;

  @Column({ name: "transfer_id", type: "uuid", unique: true })
  transferId: string;

  @Column({ name: "journal_id", type: "uuid", nullable: true })
  journalId: string | null;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: WalletFundingStatus.PENDING,
  })
  status: WalletFundingStatus;

  @Column({ name: "reverse_transfer_id", type: "uuid", nullable: true })
  reverseTransferId: string | null;

  @Column({ name: "provider_transfer_id", type: "varchar", nullable: true })
  providerTransferId: string;

  @Column({ name: "provider_metadata", type: "jsonb", nullable: true })
  providerMetadata: {};

  @Column({ name: "error_message", type: "varchar", nullable: true })
  errorMessage: string;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @OneToOne(() => TransferEntity)
  @JoinColumn({ name: "transfer_id" })
  transfer: TransferEntity;

  @ManyToOne(() => TransferEntity)
  @JoinColumn({ name: "reverse_transfer_id" })
  reverseTransfer: TransferEntity;

  @ManyToOne(() => JournalEntity)
  @JoinColumn({ name: "journal_id" })
  journal: JournalEntity;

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

  static async updateWalletFunding(
    criteria: FindOptionsWhere<WalletFundingEntity>,
    data: Partial<WalletFundingEntity>,
  ): Promise<boolean> {
    const result = await this.getRepository().update(criteria, data);
    return result.affected === 1;
  }
}
