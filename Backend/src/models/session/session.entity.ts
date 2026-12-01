import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { RefreshTokenEntity } from "models/refreshToken/refresh_token.entity";
import { ClientPlatform } from "controllers/users/types_users";
import { SessionRevokeReason } from "./session.types";

@Index("IDX_sessions_active_user", ["userId"], {
  unique: true,
  where: `"revoked_at" IS NULL`,
})
@Entity({ name: "sessions" })
export class SessionEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column("text", { name: "user_id" })
  userId: string;

  @Column({ name: "device_id", type: "varchar", length: 128 })
  deviceId: string;

  @Column({ name: "device_name", type: "varchar", length: 120, nullable: true })
  deviceName: string;

  @Column({
    name: "platform",
    type: "varchar",
    length: 40,
  })
  platform: ClientPlatform;

  @Column({ name: "app_version", type: "varchar", length: 20, nullable: true })
  appVersion: string;

  @Column({ name: "ip_address", type: "inet", nullable: true })
  ipAddress: string;

  @Column({ name: "user_agent", type: "text", nullable: true })
  userAgent: string;

  @Column({ name: "expires_at", type: "timestamp with time zone" })
  expiresAt: Date;

  @Column({ name: "last_used_at", type: "timestamp with time zone" })
  lastUsedAt: Date;

  @Column({ name: "revoked_at", type: "timestamp with time zone", nullable: true })
  revokedAt: Date;

  @Column({
    name: "revoke_reason",
    type: "varchar",
    length: 40,
    nullable: true,
  })
  revokeReason: SessionRevokeReason;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @OneToMany(() => RefreshTokenEntity, (refreshToken) => refreshToken.session)
  refreshTokens: RefreshTokenEntity[];
}
