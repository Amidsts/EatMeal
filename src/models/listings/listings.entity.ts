import {
  BaseEntity,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { DishEntity } from "models/dishes/dishes.entity";
import { UserEntity } from "models/users/users.entity";
import { Currency } from "utils/types";
import { ListingStatus } from "./listings.types";

@Entity({ name: "listings" })
@Check("CHK_listings_price_positive", `"price" > 0`)
@Check("CHK_listings_max_portion_positive", `"max_portion" > 0`)
@Check(
  "CHK_listings_reserved_portions_range",
  `"reserved_portions" >= 0 AND "reserved_portions" <= "max_portion"`,
)
@Check(
  "CHK_listings_pickup_window_order",
  `"pickup_window_start" < "pickup_window_end"`,
)
@Index("UQ_listings_dish_delivery_date", ["dishId", "deliveryDate"], {
  unique: true,
  where: `"status" <> 'CANCELLED'`,
})
@Index("IDX_listings_status_delivery_date", ["status", "deliveryDate"])
@Index("IDX_listings_cook_delivery_date", ["cookId", "deliveryDate"])
export class ListingEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "dish_id", type: "uuid" })
  dishId: string;

  @Column({ name: "cook_id", type: "text" })
  cookId: string;

  @Column({ name: "delivery_date", type: "timestamptz" })
  deliveryDate: Date;

  @Column({ name: "order_deadline", type: "timestamptz" })
  orderDeadline: Date;

  @Column({ name: "pickup_window_start", type: "timestamptz" })
  pickupWindowStart: Date;

  @Column({ name: "pickup_window_end", type: "timestamptz" })
  pickupWindowEnd: Date;

  @Column({ name: "price", type: "numeric", precision: 100, scale: 6 })
  price: string;

  @Column({ name: "currency", type: "char", length: 3, default: Currency.NGN })
  currency: Currency;

  @Column({ name: "max_portion", type: "integer" })
  maxPortion: number;

  @Column({ name: "reserved_portions", type: "integer", default: 0 })
  reservedPortions: number;

  @Column({ name: "max_portions_per_order", type: "smallint" })
  maxPortionsPerOrder: number;

  @Column({
    name: "status",
    type: "varchar",
    length: 20,
    default: ListingStatus.DRAFT,
  })
  status: ListingStatus;

  @Column({ name: "published_at", type: "timestamptz", nullable: true })
  publishedAt: Date | null;

  @Column({ name: "version", type: "integer", default: 1 })
  version: number;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => DishEntity, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "dish_id" })
  dish: DishEntity;

  @ManyToOne(() => UserEntity, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "cook_id" })
  cook: UserEntity;
}
