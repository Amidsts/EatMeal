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
import { UserEntity } from "models/users/users.entity";
import { Currency } from "utils/types";
import { DietaryTag, DishStatus } from "./dishes.types";

@Entity({ name: "dishes" })
@Check("CHK_dishes_default_price_positive", `"default_price" > 0`)
@Index("IDX_dishes_cook_status", ["cookId", "status"])
@Index("IDX_dishes_cook_created", ["cookId", "createdAt", "id"])
export class DishEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "cook_id", type: "text" })
  cookId: string;

  @Column({ name: "name", type: "varchar", length: 120 })
  name: string;

  @Column({ name: "description", type: "text" })
  description: string;

  @Column({ name: "portion_description", type: "varchar", length: 120 })
  portionDescription: string;

  @Column({ name: "default_price", type: "numeric", precision: 100, scale: 6 })
  defaultPrice: string;

  @Column({ name: "currency", type: "char", length: 3, default: Currency.NGN })
  currency: Currency;

  @Column({ name: "dietary_tags", type: "varchar", array: true, default: () => "'{}'" })
  dietaryTags: DietaryTag[];

  @Column({ name: "allergens", type: "text", array: true, default: () => "'{}'" })
  allergens: string[];

  @Column({ name: "status", type: "varchar", length: 20, default: DishStatus.ACTIVE })
  status: DishStatus;

  @Column({ name: "archived_at", type: "timestamptz", nullable: true })
  archivedAt: Date | null;

  // precision 3: the list cursor carries a JS Date (ms), so stored values must match it exactly
  @CreateDateColumn({ name: "created_at", type: "timestamptz", precision: 3 })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity, { onDelete: "RESTRICT" })
  @JoinColumn({ name: "cook_id" })
  cook: UserEntity;
}
