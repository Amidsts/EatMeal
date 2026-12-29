import { expect } from "chai";
import sinon, { SinonStub } from "sinon";
import { UserRole, UserStatus } from "controllers/users/types_users";
import * as utilAuth from "controllers/auth/util_auth";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { KycSteps, KycStepStatus } from "models/kyc/kyc.types";
import { KycStepEntity } from "models/kyc/kyc_step.entity";
import {
  fakeManager,
  fakeRepo,
  FakeRepo,
  stubTransaction,
} from "test/helpers/db";
import { makeUser } from "test/helpers/fixtures";
import { stubConfigDefaults } from "test/helpers/stubs";
import { createAddress, createDeliveryAddress } from "./index";

const input = {
  street: "2 Trens Way",
  city: "Lagos",
  state: "Lagos",
  country: "NG",
  latitude: 6.4281,
  longitude: 3.4219,
  formattedAddress: "2 Trens Way, Lagos, Nigeria",
};

describe("KYC address: one per cook/rider, never overwritten", () => {
  let txAddressRepo: FakeRepo;
  let txStepRepo: FakeRepo;
  let findStep: SinonStub;

  beforeEach(() => {
    txAddressRepo = fakeRepo();
    txAddressRepo.save.callsFake(async (data) => ({
      ...data,
      id: "address-1",
    }));
    txStepRepo = fakeRepo();
    stubTransaction(
      fakeManager(
        new Map<unknown, FakeRepo>([
          [AddressEntity, txAddressRepo],
          [KycStepEntity, txStepRepo],
        ]),
      ),
    );
    findStep = sinon.stub(KycStepEntity, "findOneBy").resolves(null);
    stubConfigDefaults();
  });

  function stubUser(role: UserRole, status = UserStatus.PENDING_VERIFICATION) {
    sinon.stub(utilAuth, "getUser").resolves(makeUser({ role, status }));
  }

  for (const [role, type] of [
    [UserRole.COOK, AddressType.KITCHEN_ADDRESS],
    [UserRole.RIDER, AddressType.HOME_ADDRESS],
  ] as const) {
    it(`should create a ${role}'s single ${type} and mark the ADDRESS step VERIFIED`, async () => {
      stubUser(role);

      const address = await createAddress({ userId: "user-1", ...input });

      const values = txAddressRepo.save.firstCall.args[0];
      expect(values).to.include({
        userId: "user-1",
        type,
        street: input.street,
      });
      expect(values.id).to.equal(undefined);
      expect(txStepRepo.save.firstCall.args[0]).to.deep.equal({
        ownerId: "user-1",
        step: KycSteps.ADDRESS,
        stepId: "address-1",
        status: KycStepStatus.VERIFIED,
      });
      expect(address.id).to.equal("address-1");
    });
  }

  it("should store a KYC address state in canonical form", async () => {
    stubUser(UserRole.COOK);

    await createAddress({ userId: "user-1", ...input, state: " lagos state " });

    expect(txAddressRepo.save.firstCall.args[0].state).to.equal("Lagos");
  });

  it("should refuse a second address once the ADDRESS step is VERIFIED, without writing", async () => {
    stubUser(UserRole.COOK);
    findStep.resolves({
      step: KycSteps.ADDRESS,
      status: KycStepStatus.VERIFIED,
    });

    const err = await createAddress({ userId: "user-1", ...input }).catch(
      (e) => e,
    );

    expect(err.statusCode).to.equal(409);
    expect(err.code).to.equal("address_already_verified");
    expect(err.message).to.equal("Address already verified for cook");
    expect(txAddressRepo.save.called).to.equal(false);
    expect(txStepRepo.save.called).to.equal(false);
  });

  it("should map a concurrent duplicate cook/rider address (unique violation) to 409", async () => {
    stubUser(UserRole.RIDER);
    txAddressRepo.save.rejects(
      Object.assign(new Error("duplicate key"), { code: "23505" }),
    );

    const err = await createAddress({ userId: "user-1", ...input }).catch(
      (e) => e,
    );

    expect(err.statusCode).to.equal(409);
    expect(err.code).to.equal("address_already_verified");
    expect(err.message).to.equal("Address already verified for rider");
    expect(txStepRepo.save.called).to.equal(false);
  });

  it("should refuse a country not in ADDRESS_SUPPORTED_COUNTRIES (default NG)", async () => {
    stubUser(UserRole.COOK);

    const err = await createAddress({
      userId: "user-1",
      ...input,
      country: "GH",
    }).catch((e) => e);

    expect(err.statusCode).to.equal(422);
    expect(err.code).to.equal("address_not_supported");
    expect(txAddressRepo.save.called).to.equal(false);
  });
});

describe("Customer delivery addresses: many per customer, no KYC", () => {
  let saveStub: SinonStub;
  let txStub: SinonStub;
  let findStep: SinonStub;

  beforeEach(() => {
    saveStub = sinon
      .stub(AddressEntity, "save")
      .callsFake(async (data: any) => ({ ...data, id: "address-new" }));
    txStub = stubTransaction(fakeManager(new Map()));
    findStep = sinon.stub(KycStepEntity, "findOneBy").resolves(null);
    stubConfigDefaults();
  });

  it("should insert a new DELIVERY_ADDRESS every time without touching KYC", async () => {
    await createDeliveryAddress({ userId: "user-1", ...input });
    const second = await createDeliveryAddress({
      userId: "user-1",
      ...input,
      street: "5 New Rd",
      country: " ng ",
    });

    expect(saveStub.callCount).to.equal(2);
    expect(saveStub.firstCall.args[0]).to.include({
      userId: "user-1",
      type: AddressType.DELIVERY_ADDRESS,
      country: "NG",
    });
    expect(saveStub.firstCall.args[0].id).to.equal(undefined);
    expect(second).to.include({ street: "5 New Rd", country: "NG" });
    expect(txStub.called).to.equal(false);
    expect(findStep.called).to.equal(false);
  });

  for (const [raw, canonical] of [
    [" lagos  STATE ", "Lagos"],
    ["Lagos State", "Lagos"],
    ["federal capital territory", "Federal Capital Territory"],
    ["AKWA   IBOM", "Akwa Ibom"],
  ]) {
    it(`should store state "${raw}" as "${canonical}"`, async () => {
      await createDeliveryAddress({ userId: "user-1", ...input, state: raw });

      expect(saveStub.firstCall.args[0].state).to.equal(canonical);
    });
  }

  it("should refuse a country not in ADDRESS_SUPPORTED_COUNTRIES (default NG)", async () => {
    const err = await createDeliveryAddress({
      userId: "user-1",
      ...input,
      country: "GH",
    }).catch((e) => e);

    expect(err.statusCode).to.equal(422);
    expect(err.code).to.equal("address_not_supported");
    expect(saveStub.called).to.equal(false);
  });
});
