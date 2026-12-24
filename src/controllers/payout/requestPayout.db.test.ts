import { randomUUID } from "crypto";
import { expect } from "chai";
import sinon from "sinon";
import { Lock } from "redlock";
import * as redlockConfig from "configs/redlock";
import * as config from "controllers/config";
import { ConfigKeys } from "controllers/config/configKeys";
import * as paystackClient from "controllers/paystack/client";
import * as transfers from "controllers/transfers";
import { PaystackTransfer } from "controllers/paystack/types_paystack";
import { getAccountBalanceAndPendingFunds } from "controllers/pendingFunds";
import { UserRole } from "controllers/users/types_users";
import { Payouts } from "models/payout/payout.entity";
import { PayoutStatus } from "models/payout/payout.types";
import { TransferQuoteEntity } from "models/transferQuotes/transfer_quote.entity";
import { TransferEntity } from "models/transfers/transfer.entity";
import { TransferStatus } from "models/transfers/transfer.types";
import {
  BASE_NGN,
  fundUser,
  makeLinkedAccount,
  makeWalletUser,
  NGN,
} from "test/helpers/money";
import { errors } from "utils/errors";
import { Currency } from "utils/types";
import { settlePayout } from "./index";
import { createPayoutQuote, requestPayout } from "./requestPayout";

function stubPaystackAccepts() {
  return sinon.stub(paystackClient, "initiatePaystackTransfer").resolves({
    status: true,
    message: "Transfer has been queued",
    data: { transfer_code: "TRF_9" },
  } as Awaited<ReturnType<typeof paystackClient.initiatePaystackTransfer>>);
}

describe("payout request", () => {
  let bola: string;
  let linkedAccountId: string;

  beforeEach(async () => {
    bola = await makeWalletUser(UserRole.COOK);
    await fundUser(bola, "1000");
    ({ id: linkedAccountId } = await makeLinkedAccount(bola));
    sinon.stub(redlockConfig, "acquireRedlock").resolves({
      acquiredRedlock: {} as Lock,
      lockExists: false,
    });
    sinon.stub(redlockConfig, "releaseRedlock").resolves(true);
  });

  const quoteFor = (amount: string) =>
    createPayoutQuote({ userId: bola, amount, linkedAccountId });

  const request = (transferQuoteId: string) =>
    requestPayout({ transferQuoteId, linkedAccountId, userId: bola });

  describe("createPayoutQuote()", () => {
    it("should save a quote from the user to base_ngn", async () => {
      const quote = await quoteFor("400");

      const stored = await TransferQuoteEntity.findOneByOrFail({
        id: quote.id,
      });
      expect(stored).to.include({
        originAmount: "400.000000",
        originCurrency: NGN,
        destinationAmount: "400.000000",
        destinationCurrency: NGN,
        senderId: bola,
        recipientId: BASE_NGN,
        linkedAccountId,
        transferId: null,
      });
    });

    it("should reject an amount below the minimum", async () => {
      await expect(quoteFor("99.99")).to.be.rejectedWith(
        errors.PAYOUT_BELOW_MINIMUM(100),
      );
      expect(await TransferQuoteEntity.count()).to.equal(0);
    });

    it("should reject another user's linked account", async () => {
      const ada = await makeWalletUser(UserRole.COOK);
      const adaAccount = await makeLinkedAccount(ada);

      await expect(
        createPayoutQuote({
          userId: bola,
          amount: "400",
          linkedAccountId: adaAccount.id,
        }),
      ).to.be.rejectedWith(errors.PAYOUT_ACCOUNT_MISSING);
    });

    it("should reject an amount above the available balance", async () => {
      await expect(quoteFor("1000.01")).to.be.rejectedWith(
        errors.WALLET_INSUFFICIENT_BALANCE.message,
      );
    });

    it("should reject an amount above the maximum payout", async () => {
      sinon
        .stub(config, "getNumberConfig")
        .callsFake(async (key: string, defaultValue = 0) =>
          key === ConfigKeys.PAYOUT_MAX_AMOUNT ? 300 : defaultValue,
        );

      await expect(quoteFor("300.01")).to.be.rejectedWith(
        errors.PAYOUT_ABOVE_MAXIMUM(300),
      );
      expect((await quoteFor("300")).id).to.be.a("string");
    });

    it("should reject an amount over the daily limit counting today's payouts", async () => {
      sinon
        .stub(config, "getNumberConfig")
        .callsFake(async (key: string, defaultValue = 0) =>
          key === ConfigKeys.PAYOUT_DAILY_LIMIT ? 500 : defaultValue,
        );
      stubPaystackAccepts();
      await request((await quoteFor("300")).id);

      await expect(quoteFor("200.01")).to.be.rejectedWith(
        errors.PAYOUT_DAILY_LIMIT_EXCEEDED,
      );
      expect((await quoteFor("200")).id).to.be.a("string");
    });
  });

  describe("requestPayout()", () => {
    it("should move the money, use the quote and send the payout", async () => {
      const initiate = stubPaystackAccepts();
      const quote = await quoteFor("400");

      const payout = await request(quote.id);

      expect(payout).to.include({
        status: PayoutStatus.SENT_FOR_PAYOUT,
        providerTransferId: "TRF_9",
        transferQuoteId: quote.id,
        linkedAccountId,
        userId: bola,
      });
      const transfer = await TransferEntity.findOneByOrFail({
        id: payout.transferId,
      });
      expect(transfer).to.include({
        status: TransferStatus.SETTLED,
        originAmount: "400.000000",
        senderId: bola,
        recipientId: BASE_NGN,
        referenceId: payout.id,
        linkedAccountId,
      });
      expect(
        (await TransferQuoteEntity.findOneByOrFail({ id: quote.id }))
          .transferId,
      ).to.equal(transfer.id);
      sinon.assert.calledOnceWithExactly(initiate, {
        amountKobo: 40000,
        recipientCode: "RCP_1",
        reference: payout.id,
      });
      const { totalBalance } = await getAccountBalanceAndPendingFunds({
        userId: bola,
        currency: NGN,
      });
      expect(totalBalance).to.equal("600.000000");
    });
    it("should settle without moving money again", async () => {
      stubPaystackAccepts();
      const payout = await request((await quoteFor("400")).id);

      await settlePayout(payout.id, {
        reference: payout.id,
        status: "success",
        transfer_code: "TRF_9",
      } as PaystackTransfer);

      await payout.reload();
      expect(payout.status).to.equal(PayoutStatus.SETTLED);
      expect(
        (await getAccountBalanceAndPendingFunds({ userId: bola, currency: NGN }))
          .totalBalance,
      ).to.equal("600.000000");
    });
    it("should refuse a used quote and send nothing more", async () => {
      const initiate = stubPaystackAccepts();
      const quote = await quoteFor("400");
      await request(quote.id);

      await expect(request(quote.id)).to.be.rejectedWith(
        errors.TRANSFER_QUOTE_USED(quote.id),
      );

      expect(await Payouts.count()).to.equal(1);
      expect(await TransferEntity.countBy({ senderId: bola })).to.equal(1);
      sinon.assert.calledOnce(initiate);
    });
    it("should let only one of two concurrent requests on a quote move money and send a payout", async () => {
      const initiate = stubPaystackAccepts();
      const quote = await quoteFor("400");

      await Promise.allSettled([request(quote.id), request(quote.id)]);

      expect(await Payouts.count()).to.equal(1);
      expect(
        await TransferEntity.countBy({
          senderId: bola,
          status: TransferStatus.SETTLED,
        }),
      ).to.equal(1);
      expect(
        (await getAccountBalanceAndPendingFunds({ userId: bola, currency: NGN }))
          .totalBalance,
      ).to.equal("600.000000");
      sinon.assert.calledOnce(initiate);
    });
    it("should refuse an unknown quote, another user's quote or another linked account", async () => {
      const quote = await quoteFor("400");
      const ada = await makeWalletUser(UserRole.COOK);
      const adaAccount = await makeLinkedAccount(ada);

      await expect(request(randomUUID())).to.be.rejectedWith(
        errors.TRANSFER_QUOTE_NOT_FOUND.message,
      );
      await expect(
        requestPayout({
          transferQuoteId: quote.id,
          linkedAccountId,
          userId: ada,
        }),
      ).to.be.rejectedWith(errors.TRANSFER_QUOTE_NOT_FOUND.message);
      await expect(
        requestPayout({
          transferQuoteId: quote.id,
          linkedAccountId: adaAccount.id,
          userId: bola,
        }),
      ).to.be.rejectedWith(errors.TRANSFER_QUOTE_NOT_FOUND.message);
      expect(await TransferEntity.countBy({ senderId: bola })).to.equal(0);
    });

    it("should refuse a quote above a maximum lowered after it was made", async () => {
      const initiate = stubPaystackAccepts();
      const quote = await quoteFor("400");
      sinon
        .stub(config, "getNumberConfig")
        .callsFake(async (key: string, defaultValue = 0) =>
          key === ConfigKeys.PAYOUT_MAX_AMOUNT ? 300 : defaultValue,
        );

      await expect(request(quote.id)).to.be.rejectedWith(
        errors.PAYOUT_ABOVE_MAXIMUM(300),
      );
      expect(await Payouts.count()).to.equal(0);
      sinon.assert.notCalled(initiate);
    });

    it("should refuse a quote whose amount is not positive", async () => {
      const initiate = stubPaystackAccepts();
      const quote = await TransferQuoteEntity.save({
        originAmount: "0",
        originCurrency: NGN,
        destinationAmount: "0",
        destinationCurrency: NGN,
        senderId: bola,
        recipientId: BASE_NGN,
        linkedAccountId,
      });

      await expect(request(quote.id)).to.be.rejectedWith(
        errors.TRANSFER_QUOTE_AMOUNT_NOT_POSITIVE(quote.id),
      );
      expect(await Payouts.count()).to.equal(0);
      sinon.assert.notCalled(initiate);
    });

    it("should refuse a quote that changes currency", async () => {
      const quote = await TransferQuoteEntity.save({
        originAmount: "400",
        originCurrency: NGN,
        destinationAmount: "0.25",
        destinationCurrency: "USD" as Currency,
        senderId: bola,
        recipientId: BASE_NGN,
        linkedAccountId,
      });

      await expect(request(quote.id)).to.be.rejectedWith(
        errors.TRANSFER_QUOTE_CHANGES_CURRENCY(quote.id),
      );
      expect(await TransferEntity.count()).to.equal(1);
    });

    it("should refuse a quote the balance no longer covers", async () => {
      const first = await quoteFor("700");
      const second = await quoteFor("700");
      stubPaystackAccepts();
      await request(first.id);

      await expect(request(second.id)).to.be.rejectedWith(
        errors.WALLET_INSUFFICIENT_BALANCE.message,
      );
      expect(await Payouts.count()).to.equal(1);
      expect(
        (await TransferQuoteEntity.findOneByOrFail({ id: second.id }))
          .transferId,
      ).to.equal(null);
    });
    it("should fail the payout and send nothing when the money cannot move", async () => {
      const initiate = stubPaystackAccepts();
      sinon
        .stub(transfers, "executeTransfer")
        .rejects(new Error(errors.WALLET_INSUFFICIENT_BALANCE.message));
      const quote = await quoteFor("400");

      await expect(request(quote.id)).to.be.rejectedWith(
        errors.WALLET_INSUFFICIENT_BALANCE.message,
      );

      const payout = await Payouts.findOneByOrFail({ transferQuoteId: quote.id });
      expect(payout.status).to.equal(PayoutStatus.FAILED);
      expect(
        (await TransferEntity.findOneByOrFail({ id: payout.transferId }))
          .status,
      ).to.equal(TransferStatus.FAILED);
      expect(
        (await TransferQuoteEntity.findOneByOrFail({ id: quote.id }))
          .transferId,
      ).to.equal(null);
      sinon.assert.notCalled(initiate);
    });

    it("should leave the payout for processStalePayouts when paystack does not accept it", async () => {
      sinon.stub(paystackClient, "initiatePaystackTransfer").resolves({
        status: false,
        message: "Insufficient balance",
      } as Awaited<ReturnType<typeof paystackClient.initiatePaystackTransfer>>);

      const payout = await request((await quoteFor("400")).id);

      expect(payout.status).to.equal(PayoutStatus.SENT_FOR_PAYOUT);
      expect(
        (await TransferEntity.findOneByOrFail({ id: payout.transferId }))
          .status,
      ).to.equal(TransferStatus.SETTLED);
    });
    it("should leave the payout for processStalePayouts on a 4xx from paystack", async () => {
      sinon.stub(paystackClient, "initiatePaystackTransfer").rejects({
        response: { status: 400, data: { message: "Invalid recipient" } },
      });

      const payout = await request((await quoteFor("400")).id);

      expect(payout.status).to.equal(PayoutStatus.SENT_FOR_PAYOUT);
      expect(
        (await getAccountBalanceAndPendingFunds({ userId: bola, currency: NGN }))
          .totalBalance,
      ).to.equal("600.000000");
    });

    it("should leave the payout for processStalePayouts when paystack's outcome is unknown", async () => {
      sinon
        .stub(paystackClient, "initiatePaystackTransfer")
        .rejects({ response: { status: 502 }, message: "bad gateway" });

      const payout = await request((await quoteFor("400")).id);

      expect(payout.status).to.equal(PayoutStatus.SENT_FOR_PAYOUT);
      expect(
        (await getAccountBalanceAndPendingFunds({ userId: bola, currency: NGN }))
          .totalBalance,
      ).to.equal("600.000000");
    });
  });
});
