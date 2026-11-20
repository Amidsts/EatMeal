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
import { PaymentStatus } from "./payment.types";

@Entity({ name: "payments" })
export class PaymentEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "order_id", type: "uuid" })
  orderId: string;

  // legacy: wallets table is no longer written (TEA-61 cutover)
  @Column({ name: "wallet_id", type: "uuid", nullable: true })
  walletId: string | null;

  @Column({ name: "amount", type: "numeric", precision: 100, scale: 6 })
  amount: string;

  @Column({ name: "currency", type: "varchar", length: 10 })
  currency: Currency;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: PaymentStatus.PENDING,
  })
  status: PaymentStatus;

  @Column({ name: "journal_id", type: "uuid", nullable: true })
  journalId: string | null;

  @Column({ name: "error_message", type: "varchar", nullable: true })
  errorMessage: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async getPayment(
    criteria: FindOptionsWhere<PaymentEntity>,
  ): Promise<PaymentEntity | null> {
    return this.getRepository().findOne({ where: criteria });
  }

  static async getPayments(
    criteria: FindOptionsWhere<PaymentEntity>,
  ): Promise<PaymentEntity[]> {
    return this.getRepository().find({ where: criteria });
  }

  static async createPayment(
    data: Partial<PaymentEntity>,
  ): Promise<PaymentEntity> {
    return this.getRepository().save(data);
  }

  static async updatePayment(
    criteria: FindOptionsWhere<PaymentEntity>,
    data: Partial<PaymentEntity>,
  ): Promise<PaymentEntity | null> {
    await this.getRepository().update(criteria, data);
    return this.getPayment(criteria);
  }
}
