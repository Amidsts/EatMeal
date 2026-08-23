import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
} from "typeorm";
import { FeatureFlagKeyType } from "./feature_flag.types";

@Entity({ name: "feature_flags" })
export class FeatureFlagEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "key", type: "varchar", length: 255, unique: true })
  key: string;

  @Column({ name: "key_type", type: "varchar", length: 20 })
  keyType: FeatureFlagKeyType;

  @Column({ name: "boolean_value", type: "boolean", nullable: true })
  booleanValue: boolean

  @Column({ name: "array_value", type: "jsonb", nullable: true })
  arrayValue:any[]

  @Column({ name: "string_value", type: "varchar", nullable: true })
  stringValue: string

  @Column({ name: "number_value", type: "float", nullable: true })
  numberValue: number

  @Column({
    name: "date_value",
    type: "timestamp with time zone",
    nullable: true,
  })
  dateValue: Date

  @Column({ name: "json_value", type: "jsonb", nullable: true })
  jsonValue: string

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async createFeatureFlag(
    data: Partial<FeatureFlagEntity>,
  ): Promise<FeatureFlagEntity> {
    return this.getRepository().save(data);
  }

  static async getFeatureFlag(
    criteria: FindOptionsWhere<FeatureFlagEntity>,
  ): Promise<FeatureFlagEntity | null> {
    return this.findOne({ where: criteria });
  }

  static async updateFeatureFlag(
    criteria: FindOptionsWhere<FeatureFlagEntity>,
    data: Partial<FeatureFlagEntity>,
  ): Promise<FeatureFlagEntity | null> {
    await this.getRepository().update(criteria, data);
    return this.getFeatureFlag(criteria);
  }
}
