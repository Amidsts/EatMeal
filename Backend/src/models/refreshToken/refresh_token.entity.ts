import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  FindOptionsWhere,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity({ name: "refresh_tokens" })
export class RefreshTokenEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "user_id", type: "varchar" })
  userId: string;

  @Column({ name: "refresh_token", type: "varchar", unique: true })
  refreshToken: string;

  @Column({ name: "expires_at", type: "timestamp with time zone" })
  expiresAt: Date;

  @Column({ name: "revoked", type: "boolean", default: false })
  revoked: boolean;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async upsertToken(
    { userId, refreshToken }: { userId: string; refreshToken?: string },
    data: Partial<RefreshTokenEntity>,
  ): Promise<RefreshTokenEntity | null> {
    const existing = await this.findOne({ where: { userId, refreshToken } });
    if (existing) {
      await this.getRepository().update(
        { id: existing.id },
        { ...data, revoked: false },
      );
      return this.findOne({ where: { id: existing.id } });
    }
    return this.getRepository().save({ userId, ...data, revoked: false });
  }

  static async findByParams(
    params: FindOptionsWhere<RefreshTokenEntity>,
  ): Promise<RefreshTokenEntity | null> {
    return this.findOne({ where: params });
  }

  static async revokeForUser(id: string): Promise<void> {
    await this.getRepository().update(
      { id},
      { revoked: true },
    );
  }
}
