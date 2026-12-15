import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
  ManyToOne,
  JoinColumn,
} from "typeorm";
import { OrderEntity } from "models/orders/order.entity";
// import { MealEntity } from "models/meal/meal.entity";

@Entity({ name: "order_items" })
export class OrderItemEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "order_id", type: "uuid" })
  orderId: string;

  @Column({ name: "meal_id", type: "uuid" })
  mealId: string;

  @Column({ name: "product_name", type: "varchar", length: 255 })
  productName: string;

  @Column({ name: "unit_price", type: "numeric", precision: 100, scale: 6 })
  unitPrice: string;

  @Column({ name: "quantity", type: "int" })
  quantity: number;

  @Column({ name: "sub_total", type: "numeric", precision: 100, scale: 6 })
  subTotal: string;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @ManyToOne(() => OrderEntity, (order) => order.items, {
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "order_id" })
  order: OrderEntity;

//   @ManyToOne(() => MealEntity)
//   @JoinColumn({ name: "meal_id" })
//   meal: MealEntity;

  static async createOrderItem(
    data: Partial<OrderItemEntity>,
  ): Promise<OrderItemEntity> {
    return this.getRepository().save(data);
  }

  static async getOrderItems(
    criteria: FindOptionsWhere<OrderItemEntity>,
  ): Promise<OrderItemEntity[]> {
    return this.find({ where: criteria });
  }
}
