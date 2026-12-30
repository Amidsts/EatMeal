import {
  BaseEntity,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Currency } from "utils/types";
import { CheckoutQuoteItem } from "controllers/orders/types_orders";

@Entity({ name: "quotes" })
@Check(
  "CHK_quotes_total_equals_parts",
  `"total" = "subtotal" + "delivery_fee" + "service_fee"`,
)
@Index("IDX_quotes_customer_created_at", ["customerId", "createdAt"])
export class CheckoutQuoteEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "customer_id", type: "text" })
  customerId: string;

  @Column({ name: "cook_id", type: "text" })
  cookId: string;

  @Column({ name: "delivery_address_id", type: "uuid" })
  deliveryAddressId: string;

  @Column({ name: "delivery_date", type: "timestamptz" })
  deliveryDate: Date;

  @Column({ name: "timezone", type: "varchar", length: 64 })
  timezone: string;

  @Column({ name: "currency", type: "char", length: 3 })
  currency: Currency;

  @Column({ name: "items", type: "jsonb" })
  items: CheckoutQuoteItem[];

  @Column({ name: "straight_line_distance", type: "integer" })
  straightLineDistance: number;

  @Column({ name: "road_distance", type: "integer" })
  roadDistance: number;

  @Column({ name: "subtotal", type: "numeric", precision: 20, scale: 6 })
  subtotal: string;

  @Column({ name: "delivery_fee", type: "numeric", precision: 20, scale: 6 })
  deliveryFee: string;

  @Column({ name: "service_fee", type: "numeric", precision: 20, scale: 6 })
  serviceFee: string;

  @Column({ name: "total", type: "numeric", precision: 20, scale: 6 })
  total: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
