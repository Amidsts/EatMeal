import { expect } from "chai";
import sinon from "sinon";
import { UserRole, UserStatus } from "controllers/users/types_users";
import * as utilAuth from "controllers/auth/util_auth";
import * as statusCtrl from "controllers/users/changeUserStatus";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { RiderProfileEntity } from "models/riderProfile/rider_profile.entity";
import { OrderEntity } from "models/orders/order.entity";
import { DeliveryEntity } from "models/delivery/delivery.entity";
import { RiderAvailabilityEntity } from "models/riderAvailability/rider_availability.entity";
import { toGeoPoint, VehicleType } from "models/address/address.types";
import {
  isRiderProfileComplete,
  updateCookProfile,
  updateRiderProfile,
} from "./profiles";
import { fakeManager, fakeRepo, stubTransaction } from "test/helpers/db";
import { makeUser } from "test/helpers/fixtures";
import { stubConfigDefaults } from "test/helpers/stubs";

const verifiedCook = () =>
  Object.assign(new CookProfileEntity(), {
    userId: "user-1",
    kitchenName: "Ada's",
    pickupLine1: "1 Allen Ave",
    pickupArea: "Ikeja",
    pickupCity: "Ikeja",
    pickupState: "Lagos",
    pickupLocation: toGeoPoint(6.6, 3.35),
    profileCompletedAt: new Date("2026-01-01"),
    verifiedAt: new Date("2026-01-02"),
  });

describe("Role profiles (02 §6.4) and re-verification on sensitive edits", () => {
  let cookRepo: ReturnType<typeof fakeRepo>;
  let change: sinon.SinonStub;

  beforeEach(() => {
    stubConfigDefaults();
    cookRepo = fakeRepo();
    stubTransaction(
      fakeManager(
        new Map<unknown, any>([
          [CookProfileEntity, cookRepo],
          [RiderProfileEntity, fakeRepo()],
        ]),
      ),
    );
    change = sinon.stub(statusCtrl, "changeUserStatus").resolves({} as any);
    sinon
      .stub(utilAuth, "getUser")
      .resolves(makeUser({ role: UserRole.COOK, status: UserStatus.ACTIVE }));
    sinon.stub(OrderEntity, "exists").resolves(false);
    sinon.stub(DeliveryEntity, "exists").resolves(false);
  });

  it("should let a verified cook rename the kitchen without re-verification", async () => {
    sinon.stub(CookProfileEntity, "findOneBy").resolves(verifiedCook());
    await updateCookProfile("user-1", { kitchenName: "Ada's Place" });
    expect(change.called).to.equal(false);
    expect(cookRepo.update.firstCall.args[1]).to.not.have.property("verifiedAt");
  });

  it("should let a verified cook nudge the pickup pin under 200 m", async () => {
    sinon.stub(CookProfileEntity, "findOneBy").resolves(verifiedCook());
    await updateCookProfile("user-1", { latitude: 6.6005, longitude: 3.35 });
    expect(change.called).to.equal(false);
  });

  it("should send a cook who moves the pickup point over 200 m back to PENDING_VERIFICATION", async () => {
    sinon.stub(CookProfileEntity, "findOneBy").resolves(verifiedCook());
    await updateCookProfile("user-1", { latitude: 6.61, longitude: 3.35 });

    expect(cookRepo.update.firstCall.args[1].verifiedAt).to.equal(null);
    expect(change.firstCall.args[0]).to.include({
      userId: "user-1",
      to: UserStatus.PENDING_VERIFICATION,
    });
  });

  it("should refuse a sensitive change with ONBOARDING_PROFILE_LOCKED while orders are live", async () => {
    sinon.stub(CookProfileEntity, "findOneBy").resolves(verifiedCook());
    (OrderEntity.exists as sinon.SinonStub).resolves(true);

    const err = await updateCookProfile("user-1", { pickupCity: "Lekki" }).catch((e) => e);

    expect(err.statusCode).to.equal(409);
    expect(err.code).to.equal("4016");
    expect(cookRepo.update.called).to.equal(false);
  });

  it("should refuse a rider vehicle change while the rider is online", async () => {
    sinon.stub(RiderProfileEntity, "findOneBy").resolves(
      Object.assign(new RiderProfileEntity(), {
        userId: "user-1",
        vehicleType: VehicleType.BICYCLE,
        serviceCity: "Lagos",
        verifiedAt: new Date(),
      }),
    );
    sinon
      .stub(RiderAvailabilityEntity, "findOneBy")
      .resolves(Object.assign(new RiderAvailabilityEntity(), { online: true }));

    const err = await updateRiderProfile("user-1", {
      vehicleType: VehicleType.MOTORCYCLE,
    }).catch((e) => e);
    expect(err.code).to.equal("4016");
  });

  it("should need a plate number for every vehicle except a bicycle", () => {
    expect(
      isRiderProfileComplete({ vehicleType: VehicleType.BICYCLE, serviceCity: "Lagos" }),
    ).to.equal(true);
    expect(
      isRiderProfileComplete({ vehicleType: VehicleType.CAR, serviceCity: "Lagos" }),
    ).to.equal(false);
  });
});
