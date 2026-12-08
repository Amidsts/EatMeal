import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { UserEntity } from "models/users/users.entity";
import { AddressEntity } from "models/address/address.entity";

@Entity({ name: "rider_profiles" })
export class RiderProfileEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "text", unique: true })
  userId: string;

  @Column({ name: "address_id", type: "uuid", nullable: true })
  addressId: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @OneToOne(() => UserEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user: UserEntity;

  @ManyToOne(() => AddressEntity, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "address_id" })
  address: AddressEntity;

  static async createOrIgnore({
    userId,
  }: {
    userId: string;
  }): Promise<RiderProfileEntity> {
    await this.getRepository()
      .createQueryBuilder()
      .insert()
      .into(RiderProfileEntity)
      .values({ userId })
      .orIgnore()
      .execute();

    return (await this.findOneBy({ userId }))!;
  }
}
