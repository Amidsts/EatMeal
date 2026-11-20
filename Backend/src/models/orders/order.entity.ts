import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  BaseEntity,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  LessThan,
} from "typeorm";
import { DeliveryOption } from "models/meal/types_meal_entity";
import { Currency } from "utils/types";
import { OrderItemEntity } from "models/order_items/order_item.entity";
import { OrderStatus } from "./order.types";

@Entity({ name: "orders" })
export class OrderEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "customer_id", type: "text" })
  customerId: string;

  @Column({ name: "cook_id", type: "text" })
  cookId: string;

  @Column({
    name: "status",
    type: "varchar",
    default: OrderStatus.PENDING,
  })
  status: OrderStatus;

  @Column({ name: "delivery_option", type: "varchar", length: 50 })
  deliveryOption: DeliveryOption;

  @Column({
    name: "delivery_fee",
    type: "numeric",
    precision: 100,
    scale: 6,
    default: 0,
  })
  deliveryFee: string;

  @Column({
    name: "service_fee",
    type: "numeric",
    precision: 100,
    scale: 6,
    default: 0,
  })
  serviceFee: string;

  @Column({
    name: "delivery_address",
    type: "varchar",
    length: 255,
  })
  deliveryAddress: string;

  @Column({ name: "sub_total", type: "numeric", precision: 100, scale: 6 })
  subTotal: string;

  @Column({ name: "total", type: "numeric", precision: 100, scale: 6 })
  total: string;

  @Column({ name: "currency", type: "varchar", length: 10, default: "NGN" })
  currency: Currency;

  @Column({ name: "dispatcher_id", type: "text", nullable: true })
  dispatcherId: string | null;

  @Column({
    name: "delivered_at",
    type: "timestamp with time zone",
    nullable: true,
  })
  deliveredAt: Date | null;

  @Column({ name: "deadline", type: "timestamp with time zone" })
  deadline: Date;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @OneToMany(() => OrderItemEntity, (orderItem) => orderItem.order)
  items: OrderItemEntity[];

  /** PAYING rows a crashed payOrder left behind, for the order payment sweeper. */
  static async getStuckPaying(
    olderThanMinutes: number,
    take: number = 50,
  ): Promise<OrderEntity[]> {
    return this.find({
      where: {
        status: OrderStatus.PAYING,
        updatedAt: LessThan(new Date(Date.now() - olderThanMinutes * 60_000)),
      },
      take,
    });
  }

  /** Orders in `statuses` whose escrow hold (pending_funds) is still pending. */
  static async getWithPendingHold(
    statuses: OrderStatus[],
    take: number = 50,
  ): Promise<OrderEntity[]> {
    return this.getRepository()
      .createQueryBuilder("o")
      .innerJoin(
        "pending_funds",
        "pf",
        "pf.reference_id = o.id AND pf.reference_type = 'order' AND pf.status = 'pending'",
      )
      .where("o.status IN (:...statuses)", { statuses })
      .take(take)
      .getMany();
  }

  static async getStuckPending(take: number = 10): Promise<OrderEntity[]> {
    return this.find({
      where: { status: OrderStatus.PENDING, deadline: LessThan(new Date()) },
      relations: { items: true },
      take,
    });
  }
}
