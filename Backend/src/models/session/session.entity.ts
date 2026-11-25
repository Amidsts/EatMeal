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

@Index("IDX_sessions_active_user", ["userId"], {
  unique: true,
  where: `"revoked" = false`,
})
@Entity({ name: "sessions" })
export class SessionEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column("varchar", { name: "user_id" })
  userId: string;

  @Column({ name: "expires_at", type: "timestamp with time zone" })
  expiresAt: Date;

  @Column({ name: "revoked", type: "boolean", default: false })
  revoked: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  @OneToMany(() => RefreshTokenEntity, (refreshToken) => refreshToken.session)
  refreshTokens: RefreshTokenEntity[];
}
