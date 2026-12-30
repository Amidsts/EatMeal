import { randomUUID } from "crypto";
import { expect } from "chai";
import { Lock } from "redlock";
import sinon, { SinonStub } from "sinon";
import { Repository } from "typeorm";
import * as redlockConfig from "configs/redlock";
import * as configController from "controllers/config";
import { processChargeEvent } from "controllers/paystack/funding";
import * as paystackClient from "controllers/paystack/client";
import { PaystackTransactionResponse } from "controllers/paystack/types_paystack";
import { getAccountBalanceAndPendingFunds } from "controllers/pendingFunds";
import { JournalEntity } from "models/journals/journal.entity";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { AppDataSource } from "models/datasource";
import { Nubans } from "models/nuban/nuban.entity";
import { NubanType } from "models/nuban/nuban.types";
import { PendingFundEntity } from "models/pendingFund/pending_fund.entity";
import { PendingFundReferenceType } from "models/pendingFund/pending_fund.types";
import { TransferEntity } from "models/transfers/transfer.entity";
import { TransferStatus, TransferType } from "models/transfers/transfer.types";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import { WalletFundingStatus } from "models/walletFunding/wallet_funding.types";
import { BASE_NGN, makeWalletUser, NGN } from "test/helpers/money";
import { errors } from "utils/errors";
import { Provider } from "utils/types";
import { seedBaseNgn } from "../../jobs/one-off/seedBaseNgn";
import { processWalletFunding } from "./index";

const CUSTOMER_CODE = "CUS_ada";

function paystackTransaction(
  overrides: Partial<PaystackTransactionResponse> = {},
) {
  return {
    status: "success",
    amount: 500_000,
    currency: "NGN",
    channel: "dedicated_nuban",
    customer: { customer_code: CUSTOMER_CODE },
    ...overrides,
  } as PaystackTransactionResponse;
}

describe("processWalletFunding()", () => {
  let ada: string;
  let fetchTransaction: SinonStub;
  let maxBalance: number;

  beforeEach(async () => {
    await seedBaseNgn();
    ada = await makeWalletUser();
    await Nubans.createOrIgnore({
      userId: ada,
      accountNumber: "0123456789",
      accountName: "Ada Obi",
      bankName: "Wema",
      bankCode: "035",
      customerCode: CUSTOMER_CODE,
      type: NubanType.NUBAN,
      provider: Provider.PAYSTACK,
    });

    maxBalance = 0;
    sinon
      .stub(configController, "getNumberConfig")
      .callsFake(async () => maxBalance);
    fetchTransaction = sinon
      .stub(paystackClient, "fetchPaystackTransaction")
      .resolves(paystackTransaction());

    const locks = new Set<string>();
    sinon.stub(redlockConfig, "acquireRedlock").callsFake(async (key) => {
      if (locks.has(key)) {
        return { acquiredRedlock: undefined as unknown as Lock, lockExists: true };
      }
      locks.add(key);
      return {
        acquiredRedlock: { resources: [key] } as unknown as Lock,
        lockExists: false,
      };
    });
    sinon.stub(redlockConfig, "releaseRedlock").callsFake(async (lock) => {
      lock.resources.forEach((key) => locks.delete(key));
      return true;
    });
  });

  afterEach(() => sinon.restore());

  const balance = () =>
    getAccountBalanceAndPendingFunds({ userId: ada, currency: NGN });

  const fundingOf = (providerReference: string) =>
    WalletFundingEntity.findOneByOrFail({ providerReference });

  async function expectCreditedOnce() {
    expect(await TransferEntity.count()).to.equal(1);
    expect(await WalletFundingEntity.count()).to.equal(1);
    expect(await LedgerEntriesEntity.count()).to.equal(2);
    expect((await balance()).availableBalance).to.equal("5000.000000");
    const transfer = await TransferEntity.findOneByOrFail({});
    const funding = await fundingOf("ref-1");
    expect(transfer.status).to.equal(TransferStatus.SETTLED);
    expect(transfer.referenceId).to.equal(funding.id);
    expect(funding).to.include({
      status: WalletFundingStatus.SETTLED,
      transferId: transfer.id,
      journalId: transfer.journalId,
      userId: ada,
    });
  }

  async function loseCommitReply(run: () => Promise<void>) {
    const transaction = AppDataSource.transaction.bind(
      AppDataSource,
    ) as (run: unknown) => Promise<unknown>;
    const stub = sinon
      .stub(AppDataSource, "transaction")
      .callsFake(async (work: unknown) => {
        await transaction(work);
        throw new Error("connection lost");
      });
    await run();
    sinon.assert.calledOnce(stub);
    stub.restore();
  }

  async function expectNothingRecorded() {
    expect(await JournalEntity.count()).to.equal(0);
    expect(await TransferEntity.count()).to.equal(0);
    expect(await WalletFundingEntity.count()).to.equal(0);
    expect(await PendingFundEntity.count()).to.equal(0);
  }

  it("should credit the nuban owner from a charge.success event", async () => {
    await processChargeEvent({
      event: "charge.success",
      data: { ...paystackTransaction({ amount: 1 }), reference: "ref-1" },
    });

    await expectCreditedOnce();
    expect(await PendingFundEntity.count()).to.equal(0);
  });

  it("should throw and record nothing when the transaction is not success", async () => {
    fetchTransaction.resolves(paystackTransaction({ status: "pending" }));

    await expect(processWalletFunding("ref-1")).to.be.rejectedWith(
      errors.WALLET_FUNDING_TRANSACTION_NOT_SUCCESSFUL("ref-1", "pending")
        .message,
    );
    await expectNothingRecorded();
  });

  it("should throw and record nothing when no nuban matches", async () => {
    for (const customer of [{ customer_code: "CUS_unknown" }, {}, undefined]) {
      fetchTransaction.resolves(
        paystackTransaction({
          customer: customer as PaystackTransactionResponse["customer"],
        }),
      );

      await expect(processWalletFunding("ref-1")).to.be.rejectedWith(
        errors.WALLET_FUNDING_NUBAN_NOT_FOUND("ref-1").message,
      );
    }
    await expectNothingRecorded();
  });

  describe("charge.failed", () => {
    const failCharge = () =>
      processChargeEvent({
        event: "charge.failed",
        data: { ...paystackTransaction(), reference: "ref-1" },
      });

    const failedAtPaystack = () =>
      fetchTransaction.resolves(
        paystackTransaction({ status: "failed", gateway_response: "declined" }),
      );

    async function leaveFundingPending() {
      const config = configController.getNumberConfig as SinonStub;
      config.onFirstCall().rejects(new Error("config down"));
      await expect(processWalletFunding("ref-1")).to.be.rejectedWith(
        "config down",
      );
    }

    it("should record nothing when no wallet funding exists", async () => {
      failedAtPaystack();

      await failCharge();

      await expectNothingRecorded();
    });

    it("should fail a pending wallet funding and its transfer", async () => {
      await leaveFundingPending();
      failedAtPaystack();

      await failCharge();
      await failCharge();

      expect(await fundingOf("ref-1")).to.include({
        status: WalletFundingStatus.FAILED,
        errorMessage: "declined",
      });
      const transfer = await TransferEntity.findOneByOrFail({});
      expect(transfer.status).to.equal(TransferStatus.FAILED);
      expect(await LedgerEntriesEntity.count()).to.equal(0);
    });

    it("should change nothing when paystack does not say failed", async () => {
      await leaveFundingPending();

      await failCharge();

      expect((await fundingOf("ref-1")).status).to.equal(
        WalletFundingStatus.PENDING,
      );
      await processWalletFunding("ref-1");
      await expectCreditedOnce();
    });

    async function expectReversedOnce() {
      expect(await balance()).to.deep.equal({
        totalBalance: "0.000000",
        pendingBalance: "0.000000",
        availableBalance: "0.000000",
      });
      expect(await LedgerEntriesEntity.count()).to.equal(4);
      const reversal = await TransferEntity.findOneByOrFail({
        type: TransferType.REVERSAL,
      });
      const funding = await fundingOf("ref-1");
      expect(funding).to.include({
        status: WalletFundingStatus.FAILED,
        errorMessage: "declined",
        reverseTransferId: reversal.id,
      });
      expect(reversal).to.include({
        senderId: ada,
        recipientId: BASE_NGN,
        referenceId: funding.id,
      });
    }

    it("should reverse the money once when it already moved", async () => {
      await processWalletFunding("ref-1");
      failedAtPaystack();

      await failCharge();
      await failCharge();

      await expectReversedOnce();
    });

    it("should reverse money blocked above the max balance", async () => {
      maxBalance = 1;
      await processWalletFunding("ref-1");
      failedAtPaystack();

      await failCharge();

      await expectReversedOnce();
    });

    it("should finish a reversal whose wallet funding update failed", async () => {
      await processWalletFunding("ref-1");
      failedAtPaystack();
      const update = sinon
        .stub(WalletFundingEntity, "updateWalletFunding")
        .rejects(new Error("connection lost"));
      await expect(failCharge()).to.be.rejectedWith("connection lost");
      update.restore();

      await failCharge();

      await expectReversedOnce();
    });

    it("should reverse once when the commit reply was lost", async () => {
      await processWalletFunding("ref-1");
      failedAtPaystack();
      await loseCommitReply(failCharge);

      await failCharge();

      await expectReversedOnce();
    });

    it("should throw and keep the wallet funding when the money was spent", async () => {
      await processWalletFunding("ref-1");
      await PendingFundEntity.save({
        userId: ada,
        amount: "1",
        currency: NGN,
        referenceType: PendingFundReferenceType.ORDER,
        referenceId: randomUUID(),
      });
      failedAtPaystack();

      await expect(failCharge()).to.be.rejectedWith(
        errors.WALLET_INSUFFICIENT_BALANCE.message,
      );

      expect(await LedgerEntriesEntity.count()).to.equal(2);
      expect((await fundingOf("ref-1")).status).to.equal(
        WalletFundingStatus.SETTLED,
      );
      const reversal = await TransferEntity.findOneByOrFail({
        type: TransferType.REVERSAL,
      });
      expect(reversal.status).to.equal(TransferStatus.FAILED);
    });
  });

  it("should credit and block the amount above the max balance", async () => {
    maxBalance = 4_999;

    await processWalletFunding("ref-1");

    expect(await balance()).to.deep.equal({
      totalBalance: "5000.000000",
      pendingBalance: "5000.000000",
      availableBalance: "0.000000",
    });
    const funding = await fundingOf("ref-1");
    expect(funding.status).to.equal(WalletFundingStatus.AWAITING_APPROVAL);
    expect(await PendingFundEntity.countBy({ referenceId: funding.id })).to.equal(
      1,
    );
  });

  it("should not block a balance equal to the max balance", async () => {
    maxBalance = 5_000;

    await processWalletFunding("ref-1");

    await expectCreditedOnce();
  });

  it("should block one of two concurrent fundings that only exceed the max together", async () => {
    maxBalance = 6_000;

    await Promise.allSettled([
      processWalletFunding("ref-1"),
      processWalletFunding("ref-2"),
    ]);
    await processWalletFunding("ref-1");
    await processWalletFunding("ref-2");

    expect(await balance()).to.deep.equal({
      totalBalance: "10000.000000",
      pendingBalance: "5000.000000",
      availableBalance: "5000.000000",
    });
  });

  it("should credit once when delivered concurrently and again afterwards", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () => processWalletFunding("ref-1")),
    );
    await processWalletFunding("ref-1");

    expect(
      results.some(({ status }) => status === "fulfilled"),
    ).to.equal(true);
    await expectCreditedOnce();
  });

  it("should credit once when the commit reply was lost", async () => {
    await loseCommitReply(() => processWalletFunding("ref-1"));
    await expectCreditedOnce();

    await processWalletFunding("ref-1");

    await expectCreditedOnce();
  });

  it("should credit once on retry when the wallet funding insert failed", async () => {
    const insert = sinon
      .stub(WalletFundingEntity, "insertData")
      .rejects(new Error("connection lost"));
    await expect(processWalletFunding("ref-1")).to.be.rejectedWith(
      "connection lost",
    );
    insert.restore();
    const [unused] = await TransferEntity.find();
    expect(unused.referenceId).to.equal(null);
    expect((await balance()).totalBalance).to.equal("0.000000");

    await processWalletFunding("ref-1");

    await unused.reload();
    expect(unused.status).to.equal(TransferStatus.PENDING);
    await unused.remove();
    await expectCreditedOnce();
  });

  it("should fail only the transfer when no value moved, then credit once on retry", async () => {
    const insert = sinon
      .stub(Repository.prototype, "insert")
      .rejects(new Error("connection lost"));

    await expect(processWalletFunding("ref-1")).to.be.rejectedWith(
      "connection lost",
    );

    const transfer = await TransferEntity.findOneByOrFail({});
    expect(transfer.status).to.equal(TransferStatus.FAILED);
    expect((await fundingOf("ref-1")).status).to.equal(
      WalletFundingStatus.PENDING,
    );
    expect(await LedgerEntriesEntity.count()).to.equal(0);
    expect((await balance()).totalBalance).to.equal("0.000000");
    insert.restore();

    await processWalletFunding("ref-1");

    await expectCreditedOnce();
  });

  it("should move no money when the block cannot be written, then finish on retry", async () => {
    maxBalance = 1;
    const save = sinon
      .stub(PendingFundEntity, "save")
      .rejects(new Error("connection lost"));
    await expect(processWalletFunding("ref-1")).to.be.rejectedWith(
      "connection lost",
    );
    save.restore();
    expect(await LedgerEntriesEntity.count()).to.equal(0);

    await processWalletFunding("ref-1");

    expect(await balance()).to.deep.equal({
      totalBalance: "5000.000000",
      pendingBalance: "5000.000000",
      availableBalance: "0.000000",
    });
  });

  it("should link the transfer on retry when setting its reference failed", async () => {
    const update = sinon
      .stub(TransferEntity, "update")
      .rejects(new Error("connection lost"));
    await expect(processWalletFunding("ref-1")).to.be.rejectedWith(
      "connection lost",
    );
    update.restore();

    await processWalletFunding("ref-1");

    await expectCreditedOnce();
  });

  it("should not count the amount twice when retried after the money moved", async () => {
    maxBalance = 6_000;
    const settle = sinon
      .stub(TransferEntity, "update")
      .callThrough()
      .withArgs(sinon.match.any, sinon.match({ status: TransferStatus.SETTLED }))
      .rejects(new Error("connection lost"));
    await expect(processWalletFunding("ref-1")).to.be.rejectedWith(
      "connection lost",
    );
    expect(settle.calledOnce).to.equal(true);
    (TransferEntity.update as SinonStub).restore();

    await processWalletFunding("ref-1");

    await expectCreditedOnce();
    expect(await PendingFundEntity.count()).to.equal(0);
  });
});
