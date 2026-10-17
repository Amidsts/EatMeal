import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";

@Index("IDX_sessions_refresh_token_id", ["refreshTokenId"], { unique: true })
@Entity({ name: "sessions" })
export class SessionEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column("varchar", { name: "user_id" })
  userId: string;

  @Column("boolean", { name: "is_active", default: true })
  isActive: boolean;

  @Column("uuid", { name: "refresh_token_id", unique: true })
  refreshTokenId: string;

  @Column({ name: "expires_at", type: "timestamp with time zone" })
  expiresAt: Date;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @OneToOne(() => RefreshTokenEntity, (refreshToken) => refreshToken.session, {
    nullable: false,
  })
  @JoinColumn({ name: "refresh_token_id" })
  refreshToken: RefreshTokenEntity;
}
