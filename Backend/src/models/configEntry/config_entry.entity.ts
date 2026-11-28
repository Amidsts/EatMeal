import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from "typeorm";
import { ConfigValueType } from "./config_entry.types";

@Entity({ name: "config_entries" })
export class ConfigEntryEntity extends BaseEntity {
  @PrimaryColumn({ name: "key", type: "varchar", length: 120 })
  key: string;

  @Column({ name: "value", type: "jsonb" })
  value: unknown;

  @Column({
    name: "value_type",
    type: "varchar",
  })
  valueType: ConfigValueType;

  @Column({ name: "description", type: "text" })
  description: string;

  @Column({ name: "min_value", type: "integer", nullable: true })
  minValue: number

  @Column({ name: "max_value", type: "integer", nullable: true })
  maxValue: number

  @Column({ name: "updated_by", type: "text", nullable: true })
  updatedBy: string

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;
}
