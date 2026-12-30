import {
  BaseEntity,
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { CartEntity } from "models/cart/cart.entity";
import { ListingEntity } from "models/listings/listings.entity";

@Entity({ name: "cart_items" })
@Check("CHK_cart_items_quantity_positive", `"quantity" > 0`)
@Index("UQ_cart_items_cart_listing", ["cartId", "listingId"], { unique: true })
@Index("IDX_cart_items_listing", ["listingId"])
export class CartItemEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "cart_id", type: "uuid" })
  cartId: string;

  @Column({ name: "listing_id", type: "uuid" })
  listingId: string;

  @Column({ name: "quantity", type: "integer" })
  quantity: number;

  @ManyToOne(() => CartEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "cart_id" })
  cart: CartEntity;

  @ManyToOne(() => ListingEntity, { onDelete: "CASCADE" })
  @JoinColumn({ name: "listing_id" })
  listing: ListingEntity;
}
