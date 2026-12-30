import { expect } from "chai";
import sinon, { SinonStub } from "sinon";
import { BankEntity } from "models/banks/banks.entity";
import * as helpers from "utils/helpers";
import { seedBanks } from "./seedBanks";

describe("seedBanks()", () => {
  const banks = [
    { name: "Zenith Bank", code: "057" },
    { name: "Goodnews Microfinance Bank", code: "50739" },
    { name: "Prospa Capital Microfinance Bank", code: "50739" },
  ];
  let fetchBanks: SinonStub;

  beforeEach(() => {
    fetchBanks = sinon
      .stub(helpers, "axiosApi")
      .resolves({ status: true, message: "Banks retrieved", data: banks });
  });

  afterEach(() => sinon.restore());

  it("should save every bank, including banks that share a code", async () => {
    await seedBanks();

    const rows = await BankEntity.find();
    expect(rows.map(({ name, code }) => ({ name, code }))).to.have.deep.members(
      banks,
    );
    expect(rows.every((row) => row.country === "NG")).to.equal(true);
  });

  it("should add only missing banks when re-run", async () => {
    await seedBanks();
    await BankEntity.delete({ code: "057" });

    await seedBanks();

    expect(await BankEntity.count()).to.equal(banks.length);
  });

  it("should not duplicate banks when two seeds run at once", async () => {
    await Promise.all([seedBanks(), seedBanks()]);

    expect(await BankEntity.count()).to.equal(banks.length);
  });

  it("should save nothing when paystack fails", async () => {
    fetchBanks.rejects(new Error("paystack down"));

    await expect(seedBanks()).to.be.rejectedWith("paystack down");
    expect(await BankEntity.count()).to.equal(0);
  });

  it("should fail when paystack returns no banks", async () => {
    fetchBanks.resolves({ status: true, message: "Banks retrieved", data: [] });

    await expect(seedBanks()).to.be.rejectedWith("paystack returned no banks");
  });
});
