import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { SessionEntity } from "models/session/session.entity";

@Index("IDX_refresh_tokens_unused_session", ["sessionId"], {
  unique: true,
  where: `"used_at" IS NULL`,
})
@Entity({ name: "refresh_tokens" })
export class RefreshTokenEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "value", type: "varchar", length: 64, unique: true })
  value: string;

  @Column({ name: "session_id", type: "uuid" })
  sessionId: string;

  @Column({ name: "used_at", type: "timestamp with time zone", nullable: true })
  usedAt: Date

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @ManyToOne(() => SessionEntity, (session) => session.refreshTokens, {
    onDelete: "CASCADE",
  })
  @JoinColumn({ name: "session_id", referencedColumnName: "id" })
  session: SessionEntity;
}
