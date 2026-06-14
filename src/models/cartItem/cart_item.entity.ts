import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  ManyToOne,
  JoinColumn,
  Index,
  In,
} from "typeorm";
import { CartEntity } from "models/cart/cart.entity";

@Index(["cartId", "mealId"], { unique: true })
@Index(["mealId"])
@Index(["cookId"])
@Entity({ name: "cart_items" })
export class CartItemEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "cart_id", type: "uuid" })
  cartId: string;

  @Column({ name: "meal_id", type: "varchar" })
  mealId: string;

  @Column({ name: "cook_id", type: "varchar", nullable: true })
  cookId: string;

  @Column({ name: "quantity", type: "int" })
  quantity: number;

  @Column({ name: "unit_price", type: "float", nullable: true })
  unitPrice: number;

  @Column({ name: "available_date", type: "timestamp with time zone", nullable: true })
  availableDate: Date;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @ManyToOne(() => CartEntity, (cart) => cart.items, { onDelete: "CASCADE" })
  @JoinColumn({ name: "cart_id" })
  cart: CartEntity;
}
