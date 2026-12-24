import { AccountBalanceEntity } from "models/accountBalance/account_balance.entity";
import { Nubans } from "models/nuban/nuban.entity";
import {
  NubanStatus,
  NubanType,
} from "models/nuban/nuban.types";
import { UserEntity } from "models/users/users.entity";
import { WalletFundingEntity } from "models/walletFunding/wallet_funding.entity";
import { WalletFundingStatus } from "models/walletFunding/wallet_funding.types";
import {
  CreatePayoutRecipientParams,
  CreatePayoutRecipientResult,
  InitializeTransactionParams,
  InitiatePayoutParams,
  InitiatePayoutResult,
  InitializeTransactionResult,
  TransactionProviderHandler,
} from "controllers/providers/types_providers";
import { paymentChannel } from "controllers/walletFunding/utils_walletfunding";
import {
  getOrCreatePaystackCustomer,
  createPaystackDedicatedAccount,
  initializeTransaction,
  fetchPaystackTransaction,
  resolveBankAccount,
  createTransferRecipient,
  initiatePaystackTransfer,
} from "./client";
import {
  PaystackInitializedTransaction,
  PaystackTransactionResponse,
} from "./types_paystack";
import createLogger, { ModuleType } from "utils/logger";
import { toMoney } from "utils/money";
import { CurrencyForCountry, Provider } from "utils/types";

const logger = createLogger(ModuleType.Controller, "PAYSTACK_HANDLER");

export const handlePaystack: TransactionProviderHandler<PaystackTransactionResponse> =
  {
    async createNuban(user: UserEntity): Promise<Nubans> {
      const userId = user.id;
      const currency = CurrencyForCountry[user.country];

      const customer = await getOrCreatePaystackCustomer({
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phoneNumber,
      });
      const customerCode = customer.customer_code;

      const existingNuban =
        "dedicated_account" in customer &&
        customer.dedicated_account?.active
          ? customer.dedicated_account
          : null;
      if (existingNuban) {
        logger.info("paystack nuban already exists, reusing", {
          userId,
          customerCode,
        });
      }

      const dedicatedAccount =
        existingNuban ??
        (await createPaystackDedicatedAccount({ customerCode }));

      const nuban = await Nubans.createOrIgnore({
        userId,
        accountNumber: dedicatedAccount.account_number,
        accountName: dedicatedAccount.account_name,
        bankName: dedicatedAccount.bank?.name,
        bankCode: String(dedicatedAccount.bank?.id ?? ""),
        customerCode,
        type: NubanType.NUBAN,
        provider: Provider.PAYSTACK,
        status: dedicatedAccount.assigned
          ? NubanStatus.ACTIVE
          : NubanStatus.INACTIVE,
        details: { customer, dedicatedAccount },
      });

      await AccountBalanceEntity.createUserAccountBalance({ userId, currency });

      logger.info("paystack nuban ensured", { userId });
      return nuban 
    },

    async initializeTransaction({
      userId,
      email,
      amount,
      currency,
      paymentMethod,
    }: InitializeTransactionParams): Promise<InitializeTransactionResult> {
      const walletFunding = await WalletFundingEntity.insertData({
        userId,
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
        authorizationUrl: transaction?.authorization_url ?? "",
      };
    },

    fetchPaystackTransaction,

    async createPayoutRecipient({
      accountNumber,
      bankCode,
      currency,
    }: CreatePayoutRecipientParams): Promise<CreatePayoutRecipientResult> {
      const resolved = await resolveBankAccount({ accountNumber, bankCode });
      if (!resolved) return null;

      const recipient = await createTransferRecipient({
        name: resolved.account_name,
        accountNumber,
        bankCode,
        currency,
      });

      return {
        accountName: resolved.account_name,
        bankName: recipient.details.bank_name,
        recipientCode: recipient.recipient_code,
      };
    },

    async initiatePayout({
      amount,
      recipientCode,
      reference,
    }: InitiatePayoutParams): Promise<InitiatePayoutResult> {
      const body = await initiatePaystackTransfer({
        amountKobo: Math.round(Number(amount) * 100),
        recipientCode,
        reference,
      });
      return {
        providerTransferId: body?.data?.transfer_code,
        data: body?.data,
      };
    },
  };
