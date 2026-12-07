import { expect } from "chai";
import sinon from "sinon";
import { UserRole, UserStatus } from "controllers/users/types_users";
import * as utilAuth from "controllers/auth/util_auth";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { CookProfileEntity } from "models/cookProfile/cook_profile.entity";
import { RiderProfileEntity } from "models/riderProfile/rider_profile.entity";
import {
  fakeManager,
  fakeRepo,
  FakeRepo,
  stubTransaction,
} from "test/helpers/db";
import { makeUser } from "test/helpers/fixtures";
import { stubConfigDefaults } from "test/helpers/stubs";
import { createAddress } from "./index";

const input = {
  street: "2 Trens Way",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
  latitude: 6.4281,
  longitude: 3.4219,
  formattedAddress: "2 Trens Way, Lagos, Nigeria",
};

describe("Single address per user (PUT /v1/address)", () => {
  let addressRepo: FakeRepo;
  let cookRepo: FakeRepo;
  let riderRepo: FakeRepo;

  beforeEach(() => {
    addressRepo = fakeRepo() as any;
    addressRepo.save.callsFake(async (data) => ({ ...data, id: data.id ?? "address-1" }));
    cookRepo = fakeRepo();
    riderRepo = fakeRepo();
    sinon.stub(AddressEntity, "getRepository").returns(addressRepo as any);
    sinon.stub(CookProfileEntity, "update").callsFake(cookRepo.update as any);
    sinon.stub(RiderProfileEntity, "update").callsFake(riderRepo.update as any);
    stubConfigDefaults();
  });

  it("should store a cook's address as KITCHEN_ADDRESS", async () => {
    sinon
      .stub(utilAuth, "getUser")
      .resolves(
        makeUser({
          role: UserRole.COOK,
          status: UserStatus.PENDING_VERIFICATION,
        }),
      );

    await createAddress({ userId: "user-1", ...input });

    expect(addressRepo.save.firstCall.args[0]).to.include({
      userId: "user-1",
      type: AddressType.KITCHEN_ADDRESS,
      formattedAddress: input.formattedAddress,
    });
    expect(addressRepo.save.firstCall.args[0].id).to.equal(undefined);
    // a cook's KITCHEN_ADDRESS is found by user id; nothing is linked on the profile
    expect(cookRepo.update.called).to.equal(false);
  });

  it("should store a rider's address as HOME_ADDRESS and link it", async () => {
    sinon
      .stub(utilAuth, "getUser")
      .resolves(
        makeUser({
          role: UserRole.RIDER,
          status: UserStatus.PENDING_VERIFICATION,
        }),
      );

    await createAddress({ userId: "user-1", ...input });

    expect(addressRepo.save.firstCall.args[0]).to.include({
      type: AddressType.HOME_ADDRESS,
    });
    expect(riderRepo.update.firstCall.args[1]).to.deep.equal({
      addressId: "address-1",
    });
  });

  it("should let a customer save a HOME_ADDRESS at any time", async () => {
    sinon
      .stub(utilAuth, "getUser")
      .resolves(
        makeUser({ role: UserRole.CUSTOMER, status: UserStatus.ACTIVE }),
      );

    await createAddress({ userId: "user-1", ...input });

    expect(addressRepo.save.firstCall.args[0]).to.include({
      type: AddressType.HOME_ADDRESS,
    });
  });

  it("should refuse a country not in ADDRESS_SUPPORTED_COUNTRIES (default NG)", async () => {
    sinon
      .stub(utilAuth, "getUser")
      .resolves(makeUser({ role: UserRole.CUSTOMER, status: UserStatus.ACTIVE }));

    const err = await createAddress({ userId: "user-1", ...input, country: "GH" }).catch((e) => e);

    expect(err.statusCode).to.equal(422);
    expect(err.code).to.equal("4017");
    expect(addressRepo.save.called).to.equal(false);
  });

  it("should overwrite the existing address and let an ACTIVE cook change it", async () => {
    sinon
      .stub(utilAuth, "getUser")
      .resolves(makeUser({ role: UserRole.COOK, status: UserStatus.ACTIVE }));
    addressRepo.findOneBy.resolves({ id: "address-9", userId: "user-1" });

    const address = await createAddress({ userId: "user-1", ...input, street: "5 New Rd" });

    expect(addressRepo.save.firstCall.args[0]).to.include({ id: "address-9", street: "5 New Rd" });
    expect(address.id).to.equal("address-9");
  });

});
