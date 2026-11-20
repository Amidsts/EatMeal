import { RouteError } from "configs/errors";
import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { BankAccountEntity } from "models/bankAccount/bank_account.entity";
import {
  BankAccountStatus,
  BankAccountType,
} from "models/bankAccount/bank_account.types";
import { UserEntity } from "models/users/users.entity";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import { WalletFundingStatus } from "models/walletFunding/wallet_funding.types";
import {
  InitializeTransactionParams,
  InitializeTransactionResult,
  TransactionProviderHandler,
  WalletView,
} from "controllers/providers/types_providers";
import { paymentChannel } from "controllers/walletFunding/utils_walletfunding";
import {
  PAYSTACK_BASE_URL,
  authHeaders,
  getOrCreatePaystackCustomer,
  createPaystackDedicatedAccount,
  initializeTransaction,
} from "./client";
import { axiosApi } from "utils/helpers";
import {
  PaystackInitializedTransaction,
  PaystackResponse,
  PaystackTransaction,
} from "./types_paystack";
import createLogger, { ModuleType } from "utils/logger";
import { toMoney } from "utils/money";
import { CurrencyForCountry, Provider } from "utils/types";

const logger = createLogger(ModuleType.Controller, "PAYSTACK_HANDLER");

export const handlePaystackTransaction: TransactionProviderHandler<PaystackTransaction> =
  {
    async createWallet(user: UserEntity): Promise<WalletView> {
      const userId = user.id;
      const currency = CurrencyForCountry[user.country];

      let bankAccount = await BankAccountEntity.getBankAccount({
        userId,
        type: BankAccountType.NUBAN,
      });
      if (!bankAccount) {
        const customer = await getOrCreatePaystackCustomer({
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          phone: user.phoneNumber,
        });
        const customerCode = customer.customer_code;

        const dedicatedAccount = await createPaystackDedicatedAccount({
          customerCode,
        });

        bankAccount = await BankAccountEntity.createBankAccount({
          userId,
          accountNumber: dedicatedAccount.account_number,
          accountName: dedicatedAccount.account_name,
          bankName: dedicatedAccount.bank?.name,
          bankCode: String(dedicatedAccount.bank?.id ?? ""),
          customerCode,
          type: BankAccountType.NUBAN,
          provider: Provider.PAYSTACK,
          status: dedicatedAccount.assigned
            ? BankAccountStatus.ACTIVE
            : BankAccountStatus.INACTIVE,
          // raw provider responses, stored as-is for audit/debugging
          details: { customer, dedicatedAccount },
        });
      }

      await AccountBalanceEntity.createQueryBuilder()
        .insert()
        .into(AccountBalanceEntity)
        .values({ userId, currency })
        .orIgnore()
        .execute();

      logger.info("paystack wallet ensured", { userId });
      return {
        balance: (await AccountBalanceEntity.findOneBy({ userId, currency }))!,
        bankAccount,
      };
    },

    async initializeTransaction({
      userId,
      email,
      amount,
      currency,
      paymentMethod,
      reference,
    }: InitializeTransactionParams): Promise<InitializeTransactionResult> {
      let walletFunding = await WalletFundingEntity.getWalletFunding({
        providerReference: reference,
      });
      if (walletFunding) {
        if (
          walletFunding.status === WalletFundingStatus.PENDING ||
          walletFunding.status === WalletFundingStatus.SETTLED
        ) {
          logger.info("duplicate wallet funding initiate, returning existing", {
            userId,
            reference,
          });
          return {
            reference: walletFunding.providerReference,
            authorizationUrl: "",
          };
        }

        throw new RouteError(
          "This funding attempt already failed. Please retry with a new request.",
          400,
        );
      }

      walletFunding = await WalletFundingEntity.insertData({
        userId,
        providerReference: reference,
        provider: Provider.PAYSTACK,
        paymentMethod,
        amount: toMoney(amount),
        currency,
        status: WalletFundingStatus.PENDING,
      });

      let transaction: PaystackInitializedTransaction;
      try {
        transaction = await initializeTransaction({
          email,
          amount,
          reference,
          channels: [paymentChannel[paymentMethod]],
        });
      } catch (error: any) {
        await WalletFundingEntity.updateWalletFunding(
          { id: walletFunding!.id },
          { errorMessage: error.message },
        );
        throw error;
      }

      await WalletFundingEntity.updateWalletFunding(
        { id: walletFunding!.id },
        {
          providerMetadata: {
            ...walletFunding?.providerMetadata,
            [WalletFundingStatus.SUBMITTED]: transaction,
          },
          status: WalletFundingStatus.SUBMITTED,
          providerReference: transaction?.reference,
        },
      );

      return {
        reference,
        authorizationUrl: transaction?.authorization_url ?? "",
      };
    },

    async verifyTransaction(reference: string): Promise<PaystackTransaction> {
      const response = await axiosApi<PaystackResponse<PaystackTransaction>>(
        `${PAYSTACK_BASE_URL}/transaction/verify/${encodeURIComponent(reference)}`,
        "get",
        authHeaders(),
      );

      return response.data;
    },
  };
