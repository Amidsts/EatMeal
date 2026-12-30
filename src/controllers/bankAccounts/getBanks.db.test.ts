import { expect } from "chai";
import { UserRole } from "controllers/users/types_users";
import { AddressEntity } from "models/address/address.entity";
import { AddressType } from "models/address/address.types";
import { BankEntity } from "models/banks/banks.entity";
import { makeWalletUser } from "test/helpers/money";
import { errors } from "utils/errors";
import { getBanks } from "./index";

describe("getBanks()", () => {
  const address = {
    street: "1 Allen Avenue",
    city: "Ikeja",
    state: "Lagos",
    country: "NG",
    latitude: 6.6,
    longitude: 3.35,
    formattedAddress: "1 Allen Avenue, Ikeja, Lagos",
  };

  beforeEach(async () => {
    await BankEntity.insert([
      { name: "Zenith Bank", code: "057", country: "NG" },
      { name: "Access Bank", code: "044", country: "NG" },
      { name: "GCB Bank", code: "040100", country: "GH" },
    ]);
  });

  for (const [role, type] of [
    [UserRole.COOK, AddressType.KITCHEN_ADDRESS],
    [UserRole.RIDER, AddressType.HOME_ADDRESS],
  ] as const) {
    it(`should list only banks in the ${role} country, by name`, async () => {
      const userId = await makeWalletUser(role);
      await AddressEntity.save({ ...address, userId, type });

      const banks = await getBanks(userId);

      expect(banks.map((bank) => bank.name)).to.deep.equal([
        "Access Bank",
        "Zenith Bank",
      ]);
    });
  }

  it("should reject a user with no kitchen or home address", async () => {
    const userId = await makeWalletUser(UserRole.COOK);

    await expect(getBanks(userId)).to.be.rejectedWith(
      errors.ADDRESS_NOT_FOUND.message,
    );
  });
});
