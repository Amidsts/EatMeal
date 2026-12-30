import { expect } from "chai";
import { Lock } from "redlock";
import sinon, { SinonStub } from "sinon";
import * as redlockConfig from "configs/redlock";
import * as providers from "controllers/providers";
import { BankAccountEntity } from "models/bankAccounts/bank_accounts.entity";
import { LinkedAccountEntity } from "models/linkedAccounts/linked_accounts.entity";
import { makeWalletUser } from "test/helpers/money";
import { errors } from "utils/errors";
import { Provider } from "utils/types";
import { resolveBankAccount } from "./index";

describe("resolveBankAccount()", () => {
  const account = { accountNumber: "0123456789", bankCode: "058" };
  let ada: string;
  let bola: string;
  let createRecipient: SinonStub;
  let acquire: SinonStub;
  let release: SinonStub;
  const lock = {} as Lock;

  beforeEach(async () => {
    ada = await makeWalletUser();
    bola = await makeWalletUser();
    acquire = sinon
      .stub(redlockConfig, "acquireRedlock")
      .resolves({ acquiredRedlock: lock, lockExists: false });
    release = sinon.stub(redlockConfig, "releaseRedlock").resolves(true);
    createRecipient = sinon.stub().resolves({
      accountName: "Ada Obi",
      bankName: "GTBank",
      recipientCode: "RCP_1",
    });
    sinon.stub(providers, "getProviderHandler").resolves({
      provider: Provider.PAYSTACK,
      handler: {
        createPayoutRecipient: createRecipient,
      } as unknown as providers.TransactionProviderHandler,
    });
  });

  afterEach(() => sinon.restore());

  it("should create the bank account and link it to the user", async () => {
    const bankAccount = await resolveBankAccount({ userId: ada, ...account });

    expect(bankAccount).to.include({
      ...account,
      accountName: "Ada Obi",
      recipientCode: "RCP_1",
    });
    expect(
      await LinkedAccountEntity.countBy({
        userId: ada,
        bankAccountId: bankAccount.id,
      }),
    ).to.equal(1);
  });

  it("should only link a second user when the bank account exists", async () => {
    const first = await resolveBankAccount({ userId: ada, ...account });
    const second = await resolveBankAccount({ userId: bola, ...account });

    expect(second.id).to.equal(first.id);
    sinon.assert.calledOnce(createRecipient);
    expect(await BankAccountEntity.count()).to.equal(1);
    expect(await LinkedAccountEntity.count()).to.equal(2);
  });

  it("should not link the same user twice", async () => {
    await resolveBankAccount({ userId: ada, ...account });
    await resolveBankAccount({ userId: ada, ...account });

    expect(await LinkedAccountEntity.count()).to.equal(1);
  });

  it("should keep the same number at another bank as its own account", async () => {
    await resolveBankAccount({ userId: ada, ...account });
    await resolveBankAccount({ userId: ada, ...account, bankCode: "044" });

    expect(await BankAccountEntity.count()).to.equal(2);
  });

  it("should save one bank account when two users resolve it at once", async () => {
    const [first, second] = await Promise.all([
      resolveBankAccount({ userId: ada, ...account }),
      resolveBankAccount({ userId: bola, ...account }),
    ]);

    expect(second.id).to.equal(first.id);
    expect(await BankAccountEntity.count()).to.equal(1);
    expect(await LinkedAccountEntity.count()).to.equal(2);
  });

  it("should finish the link on retry when it failed after the bank account was saved", async () => {
    const link = sinon
      .stub(LinkedAccountEntity, "createQueryBuilder")
      .throws(new Error("connection lost"));
    await expect(
      resolveBankAccount({ userId: ada, ...account }),
    ).to.be.rejectedWith("connection lost");
    link.restore();

    await resolveBankAccount({ userId: ada, ...account });

    sinon.assert.calledOnce(createRecipient);
    expect(await BankAccountEntity.count()).to.equal(1);
    expect(await LinkedAccountEntity.count()).to.equal(1);
  });

  it("should save nothing when the provider cannot resolve the account", async () => {
    createRecipient.resolves(null);

    await expect(
      resolveBankAccount({ userId: ada, ...account }),
    ).to.be.rejectedWith(errors.BANK_ACCOUNT_NOT_RESOLVED.message);

    expect(await BankAccountEntity.count()).to.equal(0);
    expect(await LinkedAccountEntity.count()).to.equal(0);
  });

  it("should hold a 15 minute lock on the bank account and release it", async () => {
    await resolveBankAccount({ userId: ada, ...account });

    sinon.assert.calledOnceWithExactly(
      acquire,
      "bank_account:058:0123456789",
      15 * 60_000,
    );
    sinon.assert.calledOnceWithExactly(release, lock);
  });

  it("should release the lock when the provider fails", async () => {
    createRecipient.rejects(new Error("paystack down"));

    await expect(
      resolveBankAccount({ userId: ada, ...account }),
    ).to.be.rejectedWith("paystack down");

    sinon.assert.calledOnceWithExactly(release, lock);
  });

  it("should refuse and save nothing while the lock is held", async () => {
    acquire.resolves({ acquiredRedlock: undefined, lockExists: true });

    await expect(
      resolveBankAccount({ userId: ada, ...account }),
    ).to.be.rejectedWith(errors.BANK_ACCOUNT_IN_PROGRESS.message);

    sinon.assert.notCalled(createRecipient);
    sinon.assert.notCalled(release);
    expect(await BankAccountEntity.count()).to.equal(0);
  });
});
