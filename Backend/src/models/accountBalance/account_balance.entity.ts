import {
  Entity,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  ManyToOne,
  JoinColumn,
  EntityManager,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";

@Entity({ name: "account_balances" })
export class AccountBalanceEntity extends BaseEntity {
  @Column({ name: "user_id", type: "text", primary: true })
  userId: string;

  @Column({ name: "currency", type: "varchar", length: 3, primary: true })
  currency: string;

  @Column({
    name: "balance",
    type: "numeric",
    precision: 100,
    scale: 6,
    default: 0,
  })
  balance: string;

  @Column({ name: "version", type: "bigint", default: 0 })
  version: string;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  /** Insert; if the (userId, currency) row exists keep it. Returns the stored row. */
  static async createUserAccountBalance(
    {
      userId,
      currency,
    }: {
      userId: string;
      currency: string;
    },
    manager?: EntityManager,
  ): Promise<AccountBalanceEntity> {
    const repo = manager
      ? manager.getRepository(AccountBalanceEntity)
      : this.getRepository();

    await repo
      .createQueryBuilder()
      .insert()
      .into(AccountBalanceEntity)
      .values({ userId, currency })
      .orIgnore()
      .execute();

    return (await repo.findOneBy({ userId, currency }))!;
  }
}
