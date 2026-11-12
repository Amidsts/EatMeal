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
  FindOptionsWhere,
} from "typeorm";
import { CartEntity } from "models/cart/cart.entity";
import { MealEntity } from "models/meal/meal.entity";

@Index(["cartId", "mealId"], { unique: true })
@Index(["mealId"])
@Index(["cookId"])
@Entity({ name: "cart_items" })
export class CartItemEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "cart_id", type: "uuid" })
  cartId: string;

  @Column({ name: "meal_id", type: "uuid" })
  mealId: string;

  @Column({ name: "cook_id", type: "text", nullable: true })
  cookId: string;

  @Column({ name: "quantity", type: "int" })
  quantity: number;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @ManyToOne(() => CartEntity, (cart) => cart.items, { onDelete: "CASCADE" })
  @JoinColumn({ name: "cart_id" })
  cart: CartEntity;

  @ManyToOne(() => MealEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "meal_id" })
  meal: MealEntity;

  // static async createCartItem(data: Partial<CartItemEntity>): Promise<CartItemEntity> {
  //   return this.getRepository().save(data);
  // }

  /** Insert, or set the quantity if the (cartId, mealId) row already exists. */
  static async upsertCartItem(data: {
    cartId: string;
    mealId: string;
    cookId: string;
    quantity: number;
  }): Promise<CartItemEntity | null> {
    await this.getRepository()
      .createQueryBuilder()
      .insert()
      .into(CartItemEntity)
      .values(data)
      .orUpdate(["quantity", "cook_id", "updated_at"], ["cart_id", "meal_id"])
      .execute();

    return this.getItemByParams({ cartId: data.cartId, mealId: data.mealId });
  }

  static async updateCartItem(
    criteria: FindOptionsWhere<CartItemEntity>,
    data: Partial<CartItemEntity>,
  ): Promise<CartItemEntity | null> {
    const { affected } = await this.getRepository().update(criteria, data);
    if (!affected) return null;
    return this.findOne({ where: criteria });
  }

  static async deleteCartItem(criteria: FindOptionsWhere<CartItemEntity>): Promise<void> {
    await this.getRepository().delete(criteria);
  }

  static async getItemByParams(
    params: FindOptionsWhere<CartItemEntity>,
  ): Promise<CartItemEntity | null> {
    return this.findOne({ where: params, relations:['meal'] });
  }

  static async getItemsByParams(
    params: FindOptionsWhere<CartItemEntity>,
  ): Promise<CartItemEntity[]> {
    return this.find({ where: params, relations:['meal'] });
  }
}
