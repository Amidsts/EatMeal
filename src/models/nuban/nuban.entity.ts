import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
} from "typeorm";
import { Currency } from "utils/types";
import { NubanType, NubanStatus } from "./nuban.types";

@Entity({ name: "nubans" })
export class Nubans extends BaseEntity {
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

  @Column({ name: "customer_code", type: "varchar", unique: true })
  customerCode: string

  @Column({ name: "type", type: "varchar", length: 20 })
  type: NubanType;

  @Column({ name: "provider", type: "varchar", length: 50 })
  provider: string;

  @Column({ name: "provider_account_reference", type: "varchar", nullable: true })
  providerAccountReference: string

  @Column({ name: "currency", type: "varchar", length: 10, default: "NGN" })
  currency: Currency;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: NubanStatus.ACTIVE,
  })
  status: NubanStatus;

  @Column({ name: "details", type: "jsonb", nullable: true })
  details: {};

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async createOrIgnore(
    data: Partial<Nubans>,
  ): Promise<Nubans> {
    await this.getRepository()
      .createQueryBuilder()
      .insert()
      .into(Nubans)
      .values(data)
      .orIgnore()
      .execute();

    return (await this.getRepository().findOne({
      where: { customerCode: data.customerCode },
    }))!;
  }

  static async getNuban(
    criteria: FindOptionsWhere<Nubans>,
  ): Promise<Nubans | null> {
    return this.findOne({ where: criteria });
  }
}
