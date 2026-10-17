import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { SessionEntity } from "models/session/session.entity";

@Entity({ name: "refresh_tokens" })
export class RefreshTokenEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "current_token", type: "varchar", length: 64, unique: true })
  currentToken: string;

  @Column({
    name: "previous_token",
    type: "varchar",
    length: 64,
    nullable: true,
    unique: true,
  })
  previousToken: string | null;

  @Column({ name: "revoked", type: "boolean", default: false })
  revoked: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @OneToOne(() => SessionEntity, (session) => session.refreshToken)
  session: SessionEntity;
}
