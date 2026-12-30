import { randomUUID } from "crypto";
import { expect } from "chai";
import { AppDataSource } from "models/datasource";
import { PendingFundEntity } from "models/pendingFund/pending_fund.entity";
import {
  PendingFundReferenceType,
  PendingFundStatus,
} from "models/pendingFund/pending_fund.types";
import { fundUser, makeWalletUser, NGN } from "test/helpers/money";
import { errors } from "utils/errors";
import { createPendingFund, getAccountBalanceAndPendingFunds } from "./index";

describe("pending funds controller", () => {
  let ada: string;

  beforeEach(async () => {
    ada = await makeWalletUser();
    await fundUser(ada, "5000");
  });

  const block = (
    amount: string,
    referenceType = PendingFundReferenceType.ORDER,
    referenceId: string = randomUUID(),
  ) =>
    createPendingFund({
      userId: ada,
      amount,
      currency: NGN,
      referenceType,
      referenceId,
    });

  it("should subtract every pending fund from the balance", async () => {
    await block("3000");
    await block("500", PendingFundReferenceType.PAYOUT);
    await block("250.5", PendingFundReferenceType.PAYOUT);

    expect(
      await getAccountBalanceAndPendingFunds({ userId: ada, currency: NGN }),
    ).to.deep.equal({
      pendingBalance: "3750.500000",
      totalBalance: "5000.000000",
      availableBalance: "1249.500000",
    });
  });

  it("should leave out the given pending fund", async () => {
    await block("3000");
    const { id } = await block("500", PendingFundReferenceType.PAYOUT);

    expect(
      await getAccountBalanceAndPendingFunds({
        userId: ada,
        currency: NGN,
        pendingFundId: id,
      }),
    ).to.deep.equal({
      pendingBalance: "3000.000000",
      totalBalance: "5000.000000",
      availableBalance: "2000.000000",
    });
  });

  it("should ignore released and canceled funds and other users' funds", async () => {
    const { referenceType, referenceId } = await block("3000");
    await PendingFundEntity.update(
      { referenceType, referenceId, status: PendingFundStatus.PENDING },
      { status: PendingFundStatus.CANCELED },
    );
    const bola = await makeWalletUser();
    await fundUser(bola, "100");
    await createPendingFund({
      userId: bola,
      amount: "100",
      currency: NGN,
      referenceType: PendingFundReferenceType.ORDER,
      referenceId: randomUUID(),
    });

    expect(
      await getAccountBalanceAndPendingFunds({ userId: ada, currency: NGN }),
    ).to.deep.equal({
      pendingBalance: "0.000000",
      totalBalance: "5000.000000",
      availableBalance: "5000.000000",
    });
  });

  it("should reject a user without a wallet", async () => {
    await expect(
      getAccountBalanceAndPendingFunds({ userId: randomUUID(), currency: NGN }),
    ).to.be.rejectedWith(errors.WALLET_NOT_FOUND.message);
  });

  it("should reject a block above the available balance", async () => {
    await block("3000");

    await expect(block("2000.01")).to.be.rejectedWith(
      errors.WALLET_INSUFFICIENT_BALANCE.message,
    );
    expect(await PendingFundEntity.count()).to.equal(1);
  });

  it("should let only one of two concurrent blocks take the same money", async () => {
    const results = await Promise.allSettled([block("3000"), block("3000")]);

    expect(
      results.filter(({ status }) => status === "fulfilled"),
    ).to.have.length(1);
    expect(await PendingFundEntity.count()).to.equal(1);
  });

  it("should keep one fund per reference", async () => {
    const orderId = randomUUID();

    const results = await Promise.allSettled([
      block("100", PendingFundReferenceType.ORDER, orderId),
      block("100", PendingFundReferenceType.ORDER, orderId),
    ]);

    expect(
      results.filter(({ status }) => status === "fulfilled"),
    ).to.have.length(1);
    expect(await PendingFundEntity.count()).to.equal(1);
  });

  it("should reject a zero amount and a user without a wallet", async () => {
    await expect(block("0")).to.be.rejectedWith(
      "CHK_pending_funds_amount_positive",
    );
    await expect(
      createPendingFund({
        userId: randomUUID(),
        amount: "10",
        currency: NGN,
        referenceType: PendingFundReferenceType.ORDER,
        referenceId: randomUUID(),
      }),
    ).to.be.rejectedWith(errors.WALLET_NOT_FOUND.message);
  });

  it("should roll back with the caller's transaction", async () => {
    await expect(
      AppDataSource.transaction(async (manager) => {
        await createPendingFund(
          {
            userId: ada,
            amount: "10",
            currency: NGN,
            referenceType: PendingFundReferenceType.PAYOUT,
            referenceId: randomUUID(),
          },
          manager,
        );
        throw new Error("payout failed");
      }),
    ).to.be.rejectedWith("payout failed");

    expect(await PendingFundEntity.count()).to.equal(0);
  });

  it("should close a fund once, whichever final status comes first", async () => {
    const { referenceType, referenceId } = await block("3000");
    const close = async (
      status: PendingFundStatus.RELEASED | PendingFundStatus.CANCELED,
    ) => {
      const { affected } = await PendingFundEntity.update(
        { referenceType, referenceId, status: PendingFundStatus.PENDING },
        { status },
      );
      return affected === 1;
    };

    const results = await Promise.all([
      close(PendingFundStatus.RELEASED),
      close(PendingFundStatus.CANCELED),
    ]);

    expect(results.filter(Boolean)).to.have.length(1);
    expect(await close(PendingFundStatus.CANCELED)).to.equal(false);
    const { availableBalance } = await getAccountBalanceAndPendingFunds({
      userId: ada,
      currency: NGN,
    });
    expect(availableBalance).to.equal("5000.000000");
  });
});
