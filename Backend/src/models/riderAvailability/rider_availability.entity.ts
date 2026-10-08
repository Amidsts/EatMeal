import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  BaseEntity,
  FindOptionsWhere,
  Index,
  EntityManager,
  UpdateResult,
} from "typeorm";
import { QueryDeepPartialEntity } from "typeorm/query-builder/QueryPartialEntity";

@Index(["riderId"], { unique: true })
@Index(["online", "activeDeliveryId"])
@Entity({ name: "rider_availability" })
export class RiderAvailabilityEntity extends BaseEntity {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ name: "rider_id", type: "uuid" })
  riderId: string;

  @Column({ name: "online", type: "boolean", default: false })
  online: boolean;

  @Column({ name: "last_ping_at", type: "timestamp with time zone" })
  lastPingAt: Date;

  @Column({ name: "latitude", type: "numeric", precision: 100, scale: 6 })
  latitude: string;

  @Column({ name: "longitude", type: "numeric", precision: 100, scale: 6 })
  longitude: string;

  @Column({ name: "active_delivery_id", type: "uuid", nullable: true })
  activeDeliveryId: string | null;

  @CreateDateColumn({ name: "created_at", type: "timestamp with time zone" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamp with time zone" })
  updatedAt: Date;

  static async releaseFromDelivery(
    manager: EntityManager,
    riderId: string,
    deliveryId: string,
  ): Promise<UpdateResult> {
    return manager.getRepository(RiderAvailabilityEntity).update(
      { riderId, activeDeliveryId: deliveryId },
      { activeDeliveryId: null },
    );
  }
}
