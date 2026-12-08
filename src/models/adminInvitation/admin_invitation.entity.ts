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
import { UserEntity } from "models/users/users.entity";

export enum InvitationStatus {
  PENDING = "PENDING",
  ACCEPTED = "ACCEPTED",
  REVOKED = "REVOKED",
  EXPIRED = "EXPIRED",
}

@Index("IDX_admin_invitations_pending_email", ["email"], {
  unique: true,
  where: `"status" = 'PENDING'`,
})
@Entity({ name: "admin_invitations" })
export class AdminInvitationEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "email", type: "varchar" })
  email: string;

  @Column({ name: "invited_by", type: "text" })
  invitedBy: string;

  @Column({
    name: "token_hash",
    type: "char",
    length: 64,
    unique: true,
    select: false,
  })
  tokenHash: string;

  @Column({
    name: "status",
    type: "varchar",
    length: 40,
    default: InvitationStatus.PENDING,
  })
  status: InvitationStatus;

  @Column({ name: "expires_at", type: "timestamptz" })
  expiresAt: Date;

  @Column({ name: "accepted_user_id", type: "text", nullable: true })
  acceptedUserId: string;

  @Column({ name: "accepted_at", type: "timestamptz", nullable: true })
  acceptedAt: Date;

  @Column({ name: "revoked_by", type: "text", nullable: true })
  revokedBy: string;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: "invited_by" })
  inviter: UserEntity;
}
