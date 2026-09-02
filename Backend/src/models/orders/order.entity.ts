import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  BaseEntity,
  FindOptionsWhere,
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

  @Column({ name: "customer_id", type: "uuid" })
  customerId: string;

  @Column({ name: "cook_id", type: "uuid" })
  cookId: string;

  @Column({
    name: "status",
    type: "varchar",
    default: OrderStatus.PENDING,
  })
  status: OrderStatus;

  @Column({ name: "delivery_option", type: "varchar", length: 50 })
  deliveryOption: DeliveryOption;

  @Column({ name: "delivery_fee", type: "float", default: 0 })
  deliveryFee: number;

  @Column({ name: "service_fee", type: "float", default: 0 })
  serviceFee: number;

  @Column({
    name: "delivery_address",
    type: "varchar",
    length: 255,
    nullable: true,
  })
  deliveryAddress: string | null;

  @Column({ name: "sub_total", type: "float" })
  subTotal: number;

  @Column({ name: "total", type: "float" })
  total: number;

  @Column({ name: "currency", type: "varchar", length: 10, default: "NGN" })
  currency: Currency;

  @Column({ name: "dispatcher_id", type: "uuid", nullable: true })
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

  static async createOrder(data: Partial<OrderEntity>): Promise<OrderEntity> {
    return this.getRepository().save(data);
  }

  static async getOrder(
    criteria: FindOptionsWhere<OrderEntity>,
  ): Promise<OrderEntity | null> {
    return this.findOne({ where: criteria, relations: ["items"] });
  }

  static async getOrders(
    criteria: FindOptionsWhere<OrderEntity>,
    take: number = 10,
    skip: number = 0,
  ): Promise<OrderEntity[]> {
    return this.find({
      where: criteria,
      order: { createdAt: "DESC" },
      relations: ["items"],
      take,
      skip,
    });
  }

  static async updateOrder( 
    criteria: FindOptionsWhere<OrderEntity>,
    data: Partial<OrderEntity>,
  ): Promise<OrderEntity | null> {
    await this.getRepository().update(criteria, data);
    return this.getOrder(criteria);
  }

  static async getStuckPending(take: number = 10): Promise<OrderEntity[]> {
    return this.find({
      where: { status: OrderStatus.PENDING, deadline: LessThan(new Date()) },
      relations: ["items"],
      take,
    });
  }
}
