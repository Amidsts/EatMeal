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
import {
  PendingBalanceReason,
  PendingBalanceStatus,
} from "./pending_balance.types";

@Index(["walletId", "referenceId", "reason"], { unique: true })
@Entity({ name: "pending_balances" })
export class PendingBalanceEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "wallet_id", type: "uuid" })
  walletId: string;

  @Column({ name: "reference_id", type: "uuid" })
  referenceId: string;

  @Column({ name: "reason", type: "varchar", length: 50 })
  reason: PendingBalanceReason;

  @Column({ name: "amount", type: "numeric", precision: 100, scale: 6 })
  amount: string;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: PendingBalanceStatus.HELD,
  })
  status: PendingBalanceStatus;

  @Column({
    name: "transitioned_at",
    type: "timestamp with time zone",
    nullable: true,
  })
  transitionedAt: Date | null;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async insertData(
    manager: EntityManager,
    data: Partial<PendingBalanceEntity>,
  ): Promise<void> {
    await manager
      .createQueryBuilder()
      .insert()
      .into(PendingBalanceEntity)
      .values(data)
      .execute();
  }

  static async getPendingBalance(
    manager: EntityManager,
    criteria: FindOptionsWhere<PendingBalanceEntity>,
  ): Promise<PendingBalanceEntity | null> {
    return manager
      .getRepository(PendingBalanceEntity)
      .findOne({ where: criteria });
  }

  static async release(
    manager: EntityManager,
    criteria: {
      walletId: string;
      referenceId: string;
      reason: PendingBalanceReason;
    },
  ): Promise<boolean> {
    const result = await manager
      .getRepository(PendingBalanceEntity)
      .update(
        { ...criteria, status: PendingBalanceStatus.HELD },
        { status: PendingBalanceStatus.RELEASED, transitionedAt: new Date() },
      );

    return result.affected === 1;
  }

  static async reverse(
    manager: EntityManager,
    criteria: {
      walletId: string;
      referenceId: string;
      reason: PendingBalanceReason;
    },
  ): Promise<boolean> {
    const result = await manager
      .getRepository(PendingBalanceEntity)
      .update(
        { ...criteria, status: PendingBalanceStatus.HELD },
        { status: PendingBalanceStatus.REVERSED, transitionedAt: new Date() },
      );

    return result.affected === 1;
  }
}
