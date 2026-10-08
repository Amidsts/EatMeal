import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  OneToMany,
  Index,
} from "typeorm";
import { CartItemEntity } from "models/cartItem/cart_item.entity";

@Index(["userId"], { unique: true })
@Entity({ name: "carts" })
export class CartEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "uuid" })
  userId: string;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @OneToMany(() => CartItemEntity, (item) => item.cart, { cascade: true })
  items: CartItemEntity[];

  static async getCartWithItems(userId: string): Promise<CartEntity | null> {
    return this.findOne({ where: { userId }, relations: { items: true } });
  }

  // static async getCartWithItemsAndMeals(userId: string): Promise<CartEntity | null> {
  //   return this.findOne({ where: { userId }, relations: ["items", "items.meal"] });
  // }

  static async getOrCreateCart(userId: string): Promise<CartEntity> {
    const cart = await this.findOne({ where: { userId } });
    if (cart) return cart;

    return this.getRepository().save({ userId });
  }
}
