import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from "typeorm";
import { MoneyReferenceType } from "models/transfers/transfer.types";

@Entity({ name: "journals" })
export class JournalEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "reference_type", type: "varchar", length: 40 })
  referenceType: MoneyReferenceType;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
