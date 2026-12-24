import { expect } from "chai";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { UserEntity } from "models/users/users.entity";
import { seedBaseNgn } from "./seedBaseNgn";

describe("seedBaseNgn()", () => {
  it("should leave one base_ngn user with one zero NGN balance after concurrent and repeated runs", async () => {
    await Promise.all([seedBaseNgn(), seedBaseNgn()]);
    await seedBaseNgn();

    expect(await UserEntity.countBy({ id: "base_ngn" })).to.equal(1);
    const balances = await AccountBalanceEntity.find();
    expect(balances).to.have.length(1);
    expect(balances[0]).to.include({
      userId: "base_ngn",
      currency: "NGN",
      balance: "0.000000",
    });
  });

  it("should still require a phone number for everyone else", async () => {
    await expect(
      UserEntity.createUser({
        email: "nophone@example.com",
        firstName: "Ada",
        lastName: "Obi",
      }),
    ).to.be.rejectedWith("CHK_users_phone_number_required");
  });
});
