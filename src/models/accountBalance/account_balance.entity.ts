import {
  Entity,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  ManyToOne,
  JoinColumn,
  EntityManager,
  PrimaryGeneratedColumn,
  Index,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";
import { Currency } from "utils/types";

@Entity({ name: "account_balances" })
@Index("UQ_account_balances_user_currency", ["userId", "currency"], {
  unique: true,
})
export class AccountBalanceEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "text" })
  userId: string;

  @Column({ name: "currency", type: "char", length: 3, default: Currency.NGN })
  currency: Currency;

  @Column({
    name: "balance",
    type: "numeric",
    precision: 100,
    scale: 6,
    default: 0,
  })
  balance: string;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  static async createUserAccountBalance(
    {
      userId,
      currency,
    }: {
      userId: string;
      currency: Currency;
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
