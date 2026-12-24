import { randomUUID } from "crypto";
import { expect } from "chai";
import sinon from "sinon";
import { EntityManager } from "typeorm";
import { createPendingFund } from "controllers/pendingFunds";
import { UserRole } from "controllers/users/types_users";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { AppDataSource } from "models/datasource";
import { JournalEntity } from "models/journals/journal.entity";
import { LedgerEntriesEntity } from "models/ledgerEntries/ledger_entries.entity";
import { PendingFundReferenceType } from "models/pendingFund/pending_fund.types";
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
  makeFundingTransfer,
  makeLinkedAccount,
  makeWalletUser,
  NGN,
  ngn,
} from "test/helpers/money";
import { errors } from "utils/errors";
import { Currency } from "utils/types";
import { seedBaseNgn } from "../../jobs/one-off/seedBaseNgn";
import { createTransfer, executeTransfer } from "./index";

function makeOrderTransfer(
  senderId: string,
  recipientId: string,
  amount: string,
  referenceId: string = randomUUID(),
) {
  return TransferEntity.create({
    type: TransferType.COOK_ORDER_PAYMENT,
    ...ngn(amount),
    senderId,
    recipientId,
    referenceType: MoneyReferenceType.ORDER,
    referenceId,
  }).save();
}

async function totalOf(userId: string) {
  const { balance } = await AccountBalanceEntity.findOneByOrFail({
    userId,
    currency: NGN,
  });
  return balance;
}

describe("transfers controller", () => {
  let ada: string;
  let bola: string;

  beforeEach(async () => {
    ada = await makeWalletUser();
    bola = await makeWalletUser(UserRole.COOK);
  });

  describe("createTransfer()", () => {
    it("should write a PENDING transfer from the quote that moves no money", async () => {
      await seedBaseNgn();
      const linkedAccount = await makeLinkedAccount(ada);
      const quote = await TransferQuoteEntity.save({
        ...ngn("400"),
        senderId: ada,
        recipientId: BASE_NGN,
        linkedAccountId: linkedAccount.id,
      });

      const transfer = await createTransfer({
        quote,
        linkedAccountId: linkedAccount.id,
        type: TransferType.PAYOUT,
        referenceType: MoneyReferenceType.PAYOUT,
      });

      expect(
        await TransferEntity.findOneByOrFail({ id: transfer.id }),
      ).to.include({
        type: TransferType.PAYOUT,
        status: TransferStatus.PENDING,
        originAmount: "400.000000",
        destinationAmount: "400.000000",
        senderId: ada,
        recipientId: BASE_NGN,
        referenceType: MoneyReferenceType.PAYOUT,
        referenceId: null,
        linkedAccountId: linkedAccount.id,
        journalId: null,
      });
      expect(await LedgerEntriesEntity.count()).to.equal(0);
      expect(await totalOf(ada)).to.equal("0.000000");
    });
  });

  describe("transfer rules", () => {
    it("should reject different origin and destination amounts in one currency", async () => {
      await expect(
        TransferEntity.save({
          type: TransferType.COOK_ORDER_PAYMENT,
          ...ngn("100"),
          destinationAmount: "90",
          senderId: ada,
          recipientId: bola,
          referenceType: MoneyReferenceType.ORDER,
          referenceId: randomUUID(),
        }),
      ).to.be.rejectedWith("CHK_transfers_same_currency_same_amount");
    });

    it("should reject a zero amount and a transfer to oneself", async () => {
      await expect(makeOrderTransfer(ada, bola, "0")).to.be.rejectedWith(
        "CHK_transfers_amount_positive",
      );
      await expect(makeOrderTransfer(ada, ada, "10")).to.be.rejectedWith(
        "CHK_transfers_sender_not_recipient",
      );
    });
  });

  describe("executeTransfer()", () => {
    it("should write nothing for a transfer that changes currency", async () => {
      await fundUser(ada, "100");
      const transfer = await TransferEntity.save({
        type: TransferType.COOK_ORDER_PAYMENT,
        ...ngn("100"),
        destinationAmount: "0.06",
        destinationCurrency: "USD" as Currency,
        senderId: ada,
        recipientId: bola,
        referenceType: MoneyReferenceType.ORDER,
        referenceId: randomUUID(),
      });

      await expect(executeTransfer({ transferId: transfer.id })).to.be.rejectedWith(
        "changes currency",
      );
      expect(await LedgerEntriesEntity.count()).to.equal(2);
    });

    it("should write one journal and two opposite entries", async () => {
      const transfer = await makeFundingTransfer(ada, "5000");

      await executeTransfer({ transferId: transfer.id });

      const settled = await TransferEntity.findOneByOrFail({ id: transfer.id });
      expect(settled.status).to.equal(TransferStatus.SETTLED);
      const { journalId } = settled;
      const journal = await JournalEntity.findOneByOrFail({ id: journalId! });
      expect(journal.referenceType).to.equal(MoneyReferenceType.WALLET_FUNDING);
      const entries = await LedgerEntriesEntity.find({ order: { id: "ASC" } });
      expect(
        entries.map(({ journalId, userId, amount }) => ({
          journalId,
          userId,
          amount,
        })),
      ).to.deep.equal([
        { journalId, userId: BASE_NGN, amount: "-5000.000000" },
        { journalId, userId: ada, amount: "5000.000000" },
      ]);
      expect(await totalOf(ada)).to.equal("5000.000000");
      expect(await totalOf(BASE_NGN)).to.equal("-5000.000000");
    });

    it("should refuse a settled transfer and write nothing", async () => {
      const transfer = await fundUser(ada, "5000");

      await expect(
        executeTransfer({ transferId: transfer.id }),
      ).to.be.rejectedWith(errors.TRANSFER_ALREADY_EXECUTED(transfer.id));
      expect(await JournalEntity.count()).to.equal(1);
      expect(await LedgerEntriesEntity.count()).to.equal(2);
    });

    it("should settle once when run concurrently", async () => {
      const transfer = await makeFundingTransfer(ada, "5000");

      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () =>
          executeTransfer({ transferId: transfer.id }),
        ),
      );

      expect(
        results.filter(({ status }) => status === "fulfilled"),
      ).to.have.length(1);
      for (const result of results) {
        if (result.status === "rejected") {
          expect(result.reason.message).to.equal(
            errors.TRANSFER_ALREADY_EXECUTED(transfer.id),
          );
        }
      }
      expect(await JournalEntity.count()).to.equal(1);
      expect(await LedgerEntriesEntity.count()).to.equal(2);
      expect(await totalOf(ada)).to.equal("5000.000000");
    });

    it("should write nothing when the available balance is short", async () => {
      await fundUser(ada, "100");
      const transfer = await makeOrderTransfer(ada, bola, "100.01");

      await expect(executeTransfer({ transferId: transfer.id })).to.be.rejectedWith(
        errors.WALLET_INSUFFICIENT_BALANCE.message,
      );

      await transfer.reload();
      expect(transfer.status).to.equal(TransferStatus.PENDING);
      expect(await JournalEntity.count()).to.equal(1);
      expect(await LedgerEntriesEntity.count()).to.equal(2);
    });

    it("should not spend money blocked by a pending fund", async () => {
      await fundUser(ada, "100");
      await createPendingFund({
        userId: ada,
        amount: "60",
        currency: NGN,
        referenceType: PendingFundReferenceType.ORDER,
        referenceId: randomUUID(),
      });
      const transfer = await makeOrderTransfer(ada, bola, "50");

      await expect(executeTransfer({ transferId: transfer.id })).to.be.rejectedWith(
        errors.WALLET_INSUFFICIENT_BALANCE.message,
      );
    });

    it("should let only one of two concurrent transfers spend the same money", async () => {
      await fundUser(ada, "100");
      const chidi = await makeWalletUser(UserRole.RIDER);
      const transfers = await Promise.all([
        makeOrderTransfer(ada, bola, "80"),
        makeOrderTransfer(ada, chidi, "80"),
      ]);

      const results = await Promise.allSettled(
        transfers.map(({ id }) => executeTransfer({ transferId: id })),
      );

      expect(
        results.filter(({ status }) => status === "fulfilled"),
      ).to.have.length(1);
      expect(await totalOf(ada)).to.equal("20.000000");
    });

    it("should not deadlock on opposite transfers between two users", async () => {
      await Promise.all([fundUser(ada, "1000"), fundUser(bola, "1000")]);
      const transfers = await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          index % 2
            ? makeOrderTransfer(ada, bola, "10")
            : makeOrderTransfer(bola, ada, "10"),
        ),
      );

      const results = await Promise.all(
        transfers.map(({ id }) => executeTransfer({ transferId: id })),
      );

      expect(results.every(Boolean)).to.equal(true);
      expect(await totalOf(ada)).to.equal("1000.000000");
      expect(await totalOf(bola)).to.equal("1000.000000");
    });

    it("should roll everything back when writing the entries fails, then execute on retry", async () => {
      const transfer = await makeFundingTransfer(ada, "5000");
      const getRepository = EntityManager.prototype.getRepository;
      const stub = sinon
        .stub(EntityManager.prototype, "getRepository")
        .callsFake(function (this: EntityManager, entity: any) {
          return entity === LedgerEntriesEntity
            ? ({
                insert: sinon.stub().rejects(new Error("connection lost")),
              } as any)
            : getRepository.call(this, entity);
        });

      await expect(
        executeTransfer({ transferId: transfer.id }),
      ).to.be.rejectedWith("connection lost");
      stub.restore();

      await transfer.reload();
      expect(transfer.status).to.equal(TransferStatus.PENDING);
      expect(await JournalEntity.count()).to.equal(0);

      expect(await executeTransfer({ transferId: transfer.id })).to.be.a(
        "string",
      );
      expect(await totalOf(ada)).to.equal("5000.000000");
    });

    it("should spend money blocked by the given pending fund", async () => {
      await fundUser(ada, "100");
      const fund = await createPendingFund({
        userId: ada,
        amount: "100",
        currency: NGN,
        referenceType: PendingFundReferenceType.ORDER,
        referenceId: randomUUID(),
      });
      const transfer = await makeOrderTransfer(ada, bola, "100");

      expect(
        await executeTransfer({
          transferId: transfer.id,
          pendingFundId: fund.id,
        }),
      ).to.be.a("string");

      expect(await totalOf(ada)).to.equal("0.000000");
      expect(await totalOf(bola)).to.equal("100.000000");
    });

    it("should refuse an unknown transfer", async () => {
      await expect(
        executeTransfer({ transferId: randomUUID() }),
      ).to.be.rejectedWith(errors.TRANSFER_NOT_FOUND.message);
    });

    it("should refuse a transfer that has no recipient", async () => {
      const transfer = await makeFundingTransfer(ada, "5000");
      await TransferEntity.update({ id: transfer.id }, { recipientId: null });

      await expect(executeTransfer({ transferId: transfer.id })).to.be.rejectedWith(
        "has no recipient",
      );
    });
  });

  describe("failTransfer()", () => {
    it("should fail a PENDING transfer once and stop it from settling", async () => {
      const transfer = await makeFundingTransfer(ada, "5000");

      expect(await TransferEntity.failTransfer(transfer.id)).to.equal(true);
      expect(await TransferEntity.failTransfer(transfer.id)).to.equal(false);
      await expect(
        executeTransfer({ transferId: transfer.id }),
      ).to.be.rejectedWith(errors.TRANSFER_ALREADY_EXECUTED(transfer.id));
      expect(await LedgerEntriesEntity.count()).to.equal(0);
    });

    it("should not fail a SETTLED transfer", async () => {
      const transfer = await fundUser(ada, "5000");

      expect(await TransferEntity.failTransfer(transfer.id)).to.equal(false);
    });

    it("should let only one of a concurrent settle and fail win", async () => {
      const transfer = await makeFundingTransfer(ada, "5000");

      const [executed] = await Promise.allSettled([
        executeTransfer({ transferId: transfer.id }),
        TransferEntity.failTransfer(transfer.id),
      ]);

      const { status } = await TransferEntity.findOneByOrFail({
        id: transfer.id,
      });
      const settled = status === TransferStatus.SETTLED;
      expect(executed.status === "fulfilled").to.equal(settled);
      expect(await LedgerEntriesEntity.count()).to.equal(settled ? 2 : 0);
    });
  });

  describe("ledger rules", () => {
    it("should reject changing or deleting entries and journals", async () => {
      await fundUser(ada, "100");

      for (const table of ["ledger_entries", "journals"]) {
        await expect(
          AppDataSource.query(`UPDATE ${table} SET created_at = now()`),
        ).to.be.rejectedWith("append-only");
        await expect(
          AppDataSource.query(`DELETE FROM ${table}`),
        ).to.be.rejectedWith("append-only");
      }
    });

    it("should reject a zero entry and a negative user balance", async () => {
      const transfer = await fundUser(ada, "100");
      const { journalId } = await TransferEntity.findOneByOrFail({
        id: transfer.id,
      });

      await expect(
        LedgerEntriesEntity.insert({
          journalId: journalId!,
          userId: ada,
          currency: NGN,
          amount: "0",
        }),
      ).to.be.rejectedWith("CHK_ledger_entries_amount_not_zero");
      await expect(
        LedgerEntriesEntity.insert({
          journalId: journalId!,
          userId: ada,
          currency: NGN,
          amount: "-100.000001",
        }),
      ).to.be.rejectedWith("would go negative");
    });
  });
});
