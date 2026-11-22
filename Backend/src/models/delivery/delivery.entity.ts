import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  Index,
} from "typeorm";
import { DeliveryStatus } from "./delivery.types";
import { DeliveryOfferOutcome } from "../deliveryOffer/delivery_offer.types";

@Index(["orderId"], { unique: true })
@Index(["assignedRiderId", "status"])
@Entity({ name: "deliveries" })
export class DeliveryEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "order_id", type: "uuid" })
  orderId: string;

  @Column({ name: "cook_id", type: "text" })
  cookId: string;

  @Column({ name: "customer_id", type: "text" })
  customerId: string;

  @Column({ name: "assigned_rider_id", type: "text", nullable: true })
  assignedRiderId: string

  @Column({
    name: "status",
    type: "varchar",
    length: 30,
    default: DeliveryStatus.PENDING_DISPATCH,
  })
  status: DeliveryStatus;

  @Column({
    name: "pickup_lat",
    type: "numeric",
    precision: 100,
    scale: 6,
    nullable: true,
  })
  pickupLat: string

  @Column({
    name: "pickup_lng",
    type: "numeric",
    precision: 100,
    scale: 6,
    nullable: true,
  })
  pickupLng: string

  @Column({
    name: "dropoff_lat",
    type: "numeric",
    precision: 100,
    scale: 6,
    nullable: true,
  })
  dropoffLat: string

  @Column({
    name: "dropoff_lng",
    type: "numeric",
    precision: 100,
    scale: 6,
    nullable: true,
  })
  dropoffLng: string

  @Column({ name: "delivery_fee", type: "numeric", precision: 100, scale: 6 })
  deliveryFee: string;

  @Column({ name: "dispatch_cycle", type: "int", default: 0 })
  dispatchCycle: number;

  @Column({ name: "note", type: "varchar", length: 500, nullable: true })
  note: string

  @Column({
    name: "completed_at",
    type: "timestamp with time zone",
    nullable: true,
  })
  completedAt: Date

  @Column({
    name: "failed_at",
    type: "timestamp with time zone",
    nullable: true,
  })
  failedAt: Date

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async getStalledOfferingDeliveries(
    staleSeconds: number,
  ): Promise<DeliveryEntity[]> {
    return this.getRepository()
      .createQueryBuilder("delivery")
      .where("delivery.status = :status", { status: DeliveryStatus.OFFERING })
      .andWhere(
        "delivery.updated_at < now() - make_interval(secs => :staleSeconds)",
        { staleSeconds },
      )
      .andWhere(
        `NOT EXISTS (
          SELECT 1
          FROM delivery_offers offer
          WHERE offer.delivery_id = delivery.id
            AND offer.outcome = :pendingOutcome
        )`,
        { pendingOutcome: DeliveryOfferOutcome.PENDING },
      )
      .andWhere(
        `NOT EXISTS (
          SELECT 1
          FROM delivery_offers offer
          WHERE offer.delivery_id = delivery.id
            AND offer.updated_at >= now() - make_interval(secs => :staleSeconds)
        )`,
      )
      .orderBy("delivery.updated_at", "ASC")
      .getMany();
  }
}
