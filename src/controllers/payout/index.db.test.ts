import { expect } from "chai";
import sinon from "sinon";
import { Repository } from "typeorm";
import * as paystackClient from "controllers/paystack/client";
import {
  PaystackTransfer,
  PaystackTransferWebhookEvent,
} from "controllers/paystack/types_paystack";
import { getAccountBalanceAndPendingFunds } from "controllers/pendingFunds";
import { createTransfer, executeTransfer } from "controllers/transfers";
import { UserRole } from "controllers/users/types_users";
import { JournalEntity } from "models/journals/journal.entity";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { Payouts } from "models/payout/payout.entity";
import { PayoutStatus } from "models/payout/payout.types";
import { TransferQuoteEntity } from "models/transferQuotes/transfer_quote.entity";
import { TransferEntity } from "models/transfers/transfer.entity";
import {
  MoneyReferenceType,
  TransferStatus,
  TransferType,
} from "models/transfers/transfer.types";
import {
  BASE_NGN,
  fundUser,
  makeLinkedAccount,
  makeWalletUser,
  NGN,
  ngn,
} from "test/helpers/money";
import { Provider } from "utils/types";
import {
  ensureCanFailPayout,
  ensureCanSettlePayout,
  failPayout,
  settlePayout,
} from "./index";
import { processTransferEvent } from "./processTransferEvent";

async function makePayout(
  userId: string,
  amount: string,
  status = PayoutStatus.SENT_FOR_PAYOUT,
) {
  const linkedAccount = await makeLinkedAccount(userId);
  const quote = await TransferQuoteEntity.save({
    ...ngn(amount),
    senderId: userId,
    recipientId: BASE_NGN,
    linkedAccountId: linkedAccount.id,
  });
  const journal = await JournalEntity.save({
    referenceType: MoneyReferenceType.PAYOUT,
  });
  const transfer = await createTransfer({
    quote,
    journalId: journal.id,
    linkedAccountId: linkedAccount.id,
    type: TransferType.PAYOUT,
    referenceType: MoneyReferenceType.PAYOUT,
  });
  const payout = await Payouts.create({
    userId,
    provider: Provider.PAYSTACK,
    transferId: transfer.id,
    linkedAccountId: linkedAccount.id,
    status,
  }).save();
  await TransferEntity.update(
    { id: transfer.id },
    { referenceId: payout.id },
  );
  await executeTransfer({ transferId: transfer.id });
  return payout;
}

function paystackTransfer(
  reference: string,
  status: PaystackTransfer["status"],
): PaystackTransfer {
  return {
    reference,
    status,
    transfer_code: "TRF_1",
    gateway_response: status === "failed" ? "account closed" : null,
  } as PaystackTransfer;
}

describe("payout controller", () => {
  let bola: string;

  beforeEach(async () => {
    bola = await makeWalletUser(UserRole.COOK);
    await fundUser(bola, "1000");
  });

  afterEach(() => sinon.restore());

  describe("ensureCanFailPayout()", () => {
    it("should return a PROCESSING or SENT_FOR_PAYOUT payout with its transfer", async () => {
      for (const status of [
        PayoutStatus.PROCESSING,
        PayoutStatus.SENT_FOR_PAYOUT,
      ]) {
        const payout = await makePayout(bola, "100", status);

        const result = await ensureCanFailPayout(payout.id);

        expect(result.payout.id).to.equal(payout.id);
        expect(result.transfer.id).to.equal(payout.transferId);
      }
    });

    it("should refuse every status but PROCESSING and SENT_FOR_PAYOUT", async () => {
      const payout = await makePayout(bola, "400");

      for (const status of Object.values(PayoutStatus)) {
        if (
          [PayoutStatus.PROCESSING, PayoutStatus.SENT_FOR_PAYOUT].includes(
            status,
          )
        ) {
          continue;
        }
        await Payouts.update({ id: payout.id }, { status });

        await expect(ensureCanFailPayout(payout.id)).to.be.rejectedWith(
          `cannot fail payout ${payout.id} in status ${status}`,
        );
      }
    });

    it("should refuse a payout whose transfer is not settled", async () => {
      const payout = await makePayout(bola, "400");
      await TransferEntity.update(
        { id: payout.transferId },
        { status: TransferStatus.FAILED, journalId: null },
      );

      await expect(ensureCanFailPayout(payout.id)).to.be.rejectedWith(
        "transfer is FAILED, not SETTLED",
      );
    });

    it("should refuse a payout whose journal already credits the user back", async () => {
      const payout = await makePayout(bola, "400");
      const { journalId } = await TransferEntity.findOneByOrFail({
        id: payout.transferId,
      });
      await LedgerEntriesEntity.insert([
        { journalId: journalId!, userId: BASE_NGN, currency: NGN, amount: "-400" },
        { journalId: journalId!, userId: bola, currency: NGN, amount: "400" },
      ]);

      await expect(ensureCanFailPayout(payout.id)).to.be.rejectedWith(
        "was already refunded",
      );
    });

    it("should refuse a payout whose reversal is already settled", async () => {
      const payout = await makePayout(bola, "400");
      const settledReversal = await TransferEntity.findOneByOrFail({
        recipientId: bola,
        status: TransferStatus.SETTLED,
      });
      await Payouts.update(
        { id: payout.id },
        { reverseTransferId: settledReversal.id },
      );

      await expect(ensureCanFailPayout(payout.id)).to.be.rejectedWith(
        "is already SETTLED",
      );
    });

    it("should refuse an unknown or non-uuid reference", async () => {
      const id = "8f0f6c1e-6a2b-4c8e-9d3e-1b2c3d4e5f60";
      await expect(ensureCanFailPayout(id)).to.be.rejectedWith(
        `unknown payout ${id}`,
      );
      await expect(ensureCanFailPayout("nope")).to.be.rejectedWith(
        "unknown payout nope",
      );
    });
  });

  describe("ensureCanSettlePayout()", () => {
    it("should return a SENT_FOR_PAYOUT payout with its transfer's journal", async () => {
      const payout = await makePayout(bola, "400");

      const result = await ensureCanSettlePayout(payout.id);

      const transfer = await TransferEntity.findOneByOrFail({
        id: payout.transferId,
      });
      expect(result.payout.id).to.equal(payout.id);
      expect(result.journalId).to.equal(transfer.journalId);
    });

    it("should refuse every status but SENT_FOR_PAYOUT", async () => {
      const payout = await makePayout(bola, "400");

      for (const status of Object.values(PayoutStatus)) {
        if (status === PayoutStatus.SENT_FOR_PAYOUT) continue;
        await Payouts.update({ id: payout.id }, { status });

        await expect(ensureCanSettlePayout(payout.id)).to.be.rejectedWith(
          `cannot settle payout ${payout.id} in status ${status}`,
        );
      }
    });

    it("should refuse a payout whose transfer is not settled", async () => {
      const payout = await makePayout(bola, "400");
      await TransferEntity.update(
        { id: payout.transferId },
        { status: TransferStatus.FAILED, journalId: null },
      );

      await expect(ensureCanSettlePayout(payout.id)).to.be.rejectedWith(
        "transfer is FAILED, not SETTLED",
      );
    });

    it("should refuse an unknown or non-uuid reference", async () => {
      const id = "8f0f6c1e-6a2b-4c8e-9d3e-1b2c3d4e5f60";
      await expect(ensureCanSettlePayout(id)).to.be.rejectedWith(
        `unknown payout ${id}`,
      );
      await expect(ensureCanSettlePayout("nope")).to.be.rejectedWith(
        "unknown payout nope",
      );
    });
  });

  describe("settlePayout()", () => {
    it("should settle the transfer, link it to the payout and mark the payout SETTLED", async () => {
      const payout = await makePayout(bola, "400");

      await settlePayout(
        payout.id,
        paystackTransfer(payout.id, "success"),
      );

      await payout.reload();
      expect(payout.status).to.equal(PayoutStatus.SETTLED);
      expect(payout.providerTransferId).to.equal("TRF_1");
      const transfer = await TransferEntity.findOneByOrFail({
        id: payout.transferId,
      });
      expect(transfer.status).to.equal(TransferStatus.SETTLED);
      expect(payout.journalId).to.equal(transfer.journalId);
      expect(transfer.referenceId).to.equal(payout.id);
      expect(
        await getAccountBalanceAndPendingFunds({ userId: bola, currency: NGN }),
      ).to.deep.equal({
        pendingBalance: "0.000000",
        totalBalance: "600.000000",
        availableBalance: "600.000000",
      });
    });

    it("should settle once and refuse later and concurrent settles", async () => {
      const payout = await makePayout(bola, "400");
      const settle = () =>
        settlePayout(
          payout.id,
          paystackTransfer(payout.id, "success"),
        );

      const results = await Promise.allSettled([settle(), settle()]);

      expect(
        results.filter(({ status }) => status === "fulfilled"),
      ).to.have.length(1);
      await expect(settle()).to.be.rejectedWith("cannot settle payout");

      const { totalBalance } = await getAccountBalanceAndPendingFunds({
        userId: bola,
        currency: NGN,
      });
      expect(totalBalance).to.equal("600.000000");
    });

    it("should refuse a FAILED payout and change nothing", async () => {
      const payout = await makePayout(bola, "400");
      await failPayout(payout.id, { reason: "rejected" });

      await expect(
        settlePayout(
          payout.id,
          paystackTransfer(payout.id, "success"),
        ),
      ).to.be.rejectedWith("cannot settle payout");

      await payout.reload();
      expect(payout.status).to.equal(PayoutStatus.FAILED);
      const { totalBalance } = await getAccountBalanceAndPendingFunds({
        userId: bola,
        currency: NGN,
      });
      expect(totalBalance).to.equal("1000.000000");
    });

    it("should reject an unknown reference", async () => {
      await expect(
        settlePayout("nope", paystackTransfer("nope", "success")),
      ).to.be.rejectedWith("unknown payout nope");
    });
  });

  describe("failPayout()", () => {
    it("should refund the moved money with a reversal in the original journal", async () => {
      const payout = await makePayout(bola, "400");

      await failPayout(payout.id, { reason: "account closed" });

      await payout.reload();
      expect(payout.status).to.equal(PayoutStatus.FAILED);
      expect(payout.errorMessage).to.equal("account closed");
      const transfer = await TransferEntity.findOneByOrFail({
        id: payout.transferId,
      });
      expect(transfer.status).to.equal(TransferStatus.SETTLED);
      expect(
        await TransferEntity.findOneByOrFail({ id: payout.reverseTransferId! }),
      ).to.include({
        type: TransferType.REVERSAL,
        status: TransferStatus.SETTLED,
        senderId: BASE_NGN,
        recipientId: bola,
        referenceId: payout.id,
        journalId: transfer.journalId,
      });
      expect(
        await LedgerEntriesEntity.countBy({ journalId: transfer.journalId! }),
      ).to.equal(4);
      const { availableBalance } = await getAccountBalanceAndPendingFunds({
        userId: bola,
        currency: NGN,
      });
      expect(availableBalance).to.equal("1000.000000");
    });

    it("should fail the reversal and leave the payout when the ledger write breaks, then refund once on retry", async () => {
      const payout = await makePayout(bola, "400");
      const writeEntries = sinon
        .stub(Repository.prototype, "insert")
        .rejects(new Error("connection lost"));

      await expect(
        failPayout(payout.id, { reason: "account closed" }),
      ).to.be.rejectedWith("connection lost");
      writeEntries.restore();

      await payout.reload();
      expect(payout.status).to.equal(PayoutStatus.SENT_FOR_PAYOUT);
      expect(payout.reverseTransferId).to.equal(null);
      expect(
        await TransferEntity.countBy({
          type: TransferType.REVERSAL,
          status: TransferStatus.FAILED,
        }),
      ).to.equal(1);
      expect(
        (await getAccountBalanceAndPendingFunds({ userId: bola, currency: NGN }))
          .totalBalance,
      ).to.equal("600.000000");

      await failPayout(payout.id, { reason: "account closed" });

      expect(
        (await getAccountBalanceAndPendingFunds({ userId: bola, currency: NGN }))
          .totalBalance,
      ).to.equal("1000.000000");
      expect(
        await TransferEntity.countBy({
          type: TransferType.REVERSAL,
          status: TransferStatus.SETTLED,
        }),
      ).to.equal(1);
    });

    it("should refuse to fail a FAILED payout and refund only once", async () => {
      const payout = await makePayout(bola, "400");
      await failPayout(payout.id, { reason: "account closed" });

      await expect(
        failPayout(payout.id, { reason: "account closed" }),
      ).to.be.rejectedWith("cannot fail payout");

      expect(
        (await getAccountBalanceAndPendingFunds({ userId: bola, currency: NGN }))
          .totalBalance,
      ).to.equal("1000.000000");
    });

    it("should refuse a payout whose transfer never moved money and change nothing", async () => {
      const payout = await makePayout(bola, "400");
      await TransferEntity.update(
        { id: payout.transferId },
        { status: TransferStatus.FAILED, journalId: null },
      );

      await expect(
        failPayout(payout.id, { reason: "insufficient" }),
      ).to.be.rejectedWith("not SETTLED");

      await payout.reload();
      expect(payout.status).to.equal(PayoutStatus.SENT_FOR_PAYOUT);
      expect(
        await TransferEntity.countBy({ type: TransferType.REVERSAL }),
      ).to.equal(0);
    });

    it("should refund only once when failed concurrently", async () => {
      const payout = await makePayout(bola, "400");

      const results = await Promise.allSettled([
        failPayout(payout.id, { reason: "failed" }),
        failPayout(payout.id, { reason: "failed" }),
      ]);

      expect(
        results.filter(({ status }) => status === "fulfilled"),
      ).to.have.length(1);
      expect(
        (await getAccountBalanceAndPendingFunds({ userId: bola, currency: NGN }))
          .totalBalance,
      ).to.equal("1000.000000");
      expect(
        await TransferEntity.countBy({
          type: TransferType.REVERSAL,
          status: TransferStatus.SETTLED,
        }),
      ).to.equal(1);
    });

    it("should refuse a SETTLED payout", async () => {
      const payout = await makePayout(bola, "400");
      await settlePayout(
        payout.id,
        paystackTransfer(payout.id, "success"),
      );

      await expect(
        failPayout(payout.id, { reason: "late" }),
      ).to.be.rejectedWith("cannot fail payout");
    });

    it("should let only one of a concurrent settle and fail win", async () => {
      const payout = await makePayout(bola, "400");

      const results = await Promise.allSettled([
        settlePayout(
          payout.id,
          paystackTransfer(payout.id, "success"),
        ),
        failPayout(payout.id, { reason: "failed" }),
      ]);

      expect(
        results.filter(({ status }) => status === "fulfilled"),
      ).to.have.length(1);
      await payout.reload();
      const { totalBalance } = await getAccountBalanceAndPendingFunds({
        userId: bola,
        currency: NGN,
      });
      expect(totalBalance).to.equal(
        payout.status === PayoutStatus.SETTLED ? "600.000000" : "1000.000000",
      );
    });
  });

  describe("processTransferEvent()", () => {
    const webhook = (
      event: PaystackTransferWebhookEvent["event"],
      reference: string,
    ): PaystackTransferWebhookEvent => ({
      event,
      data: paystackTransfer(
        reference,
        event.split(".")[1] as PaystackTransfer["status"],
      ),
    });

    it("should ignore an event that paystack does not confirm", async () => {
      const payout = await makePayout(bola, "400");
      sinon
        .stub(paystackClient, "verifyPaystackTransfer")
        .resolves(paystackTransfer(payout.id, "failed"));

      await processTransferEvent(
        webhook("transfer.success", payout.id),
      );

      await payout.reload();
      expect(payout.status).to.equal(PayoutStatus.SENT_FOR_PAYOUT);
    });

    it("should settle on a confirmed transfer.success", async () => {
      const payout = await makePayout(bola, "400");
      sinon
        .stub(paystackClient, "verifyPaystackTransfer")
        .resolves(paystackTransfer(payout.id, "success"));

      await processTransferEvent(
        webhook("transfer.success", payout.id),
      );

      await payout.reload();
      expect(payout.status).to.equal(PayoutStatus.SETTLED);
    });

    it("should fail on a confirmed transfer.failed with the gateway response", async () => {
      const payout = await makePayout(bola, "400");
      sinon
        .stub(paystackClient, "verifyPaystackTransfer")
        .resolves(paystackTransfer(payout.id, "failed"));

      await processTransferEvent(
        webhook("transfer.failed", payout.id),
      );

      await payout.reload();
      expect(payout.status).to.equal(PayoutStatus.FAILED);
      expect(payout.errorMessage).to.equal("account closed");
    });
  });
});
