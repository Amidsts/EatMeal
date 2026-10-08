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
  MoreThan,
  UpdateResult,
} from "typeorm";
import { QueryDeepPartialEntity } from "typeorm/query-builder/QueryPartialEntity";
import { DeliveryOfferOutcome } from "./delivery_offer.types";

@Index(["deliveryId", "outcome"])
@Index("uq_delivery_offers_one_pending", ["deliveryId"], {
  unique: true,
  where: `"outcome" = 'PENDING'`,
})
@Index(["riderId", "outcome"])
@Entity({ name: "delivery_offers" })
export class DeliveryOfferEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "delivery_id", type: "uuid" })
  deliveryId: string;

  @Column({ name: "rider_id", type: "uuid" })
  riderId: string;

  @Column({ name: "cycle", type: "int", default: 0 })
  cycle: number;

  @Column({ name: "offered_at", type: "timestamp with time zone" })
  offeredAt: Date;

  @Column({ name: "expires_at", type: "timestamp with time zone" })
  expiresAt: Date;

  @Column({
    name: "outcome",
    type: "varchar",
    length: 20,
    default: DeliveryOfferOutcome.PENDING,
  })
  outcome: DeliveryOfferOutcome;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async findManyByParams(
    params: FindOptionsWhere<DeliveryOfferEntity>,
    manager?: EntityManager,
  ): Promise<DeliveryOfferEntity[]> {
    const repository = manager
      ? manager.getRepository(DeliveryOfferEntity)
      : this.getRepository();
    return repository.find({ where: params });
  }

  static async updateByParams(
    params: FindOptionsWhere<DeliveryOfferEntity>,
    data: QueryDeepPartialEntity<DeliveryOfferEntity>,
    manager?: EntityManager,
  ): Promise<UpdateResult> {
    const repository = manager
      ? manager.getRepository(DeliveryOfferEntity)
      : this.getRepository();
    return repository.update(params, data);
  }

  static async getStalePendingOffers(
    graceSeconds: number,
    take: number = 50,
  ): Promise<DeliveryOfferEntity[]> {
    return this.getRepository()
      .createQueryBuilder("offer")
      .where("offer.outcome = :pending", {
        pending: DeliveryOfferOutcome.PENDING,
      })
      .andWhere("offer.expires_at < now() - make_interval(secs => :grace)", {
        grace: graceSeconds,
      })
      .orderBy("offer.expires_at", "ASC")
      .take(take)
      .getMany();
  }
}
