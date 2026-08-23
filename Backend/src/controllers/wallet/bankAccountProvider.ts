import { RouteError } from "configs/errors";
import { getStringFlag } from "controllers/featureFlag";
import { FlagKeys } from "controllers/featureFlag/flagKeys";
import {
  createPaystackCustomer,
  createPaystackDedicatedAccount,
} from "controllers/paystack/client";
import { BankAccountStatus } from "models/bankAccount/bank_account.types";
import { Provider } from "utils/types";

export interface ProviderBankAccount {
  provider: Provider;
  customerCode: string;
  accountNumber: string;
  accountName: string;
  bankName: string;
  bankCode: string;
  status: BankAccountStatus;
  // raw provider responses, stored as-is on BankAccountEntity for audit/debugging
  details: Record<string, unknown>;
}

export async function createProviderBankAccount({
  email,
  firstName,
  lastName,
  phone,
}: {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
}): Promise<ProviderBankAccount> {
  const provider = await getStringFlag(
    FlagKeys.WALLET_BANK_ACCOUNT_PROVIDER,
    Provider.PAYSTACK,
  );

  switch (provider) {
    case Provider.PAYSTACK: {
      const customer = await createPaystackCustomer({
        email,
        firstName,
        lastName,
        phone,
      });
      const customerCode = customer.customer_code;

      const dedicatedAccount = await createPaystackDedicatedAccount({
        customerCode,
      });

      return {
        provider: Provider.PAYSTACK,
        customerCode,
        accountNumber: dedicatedAccount.account_number,
        accountName: dedicatedAccount.account_name,
        bankName: dedicatedAccount.bank?.name,
        bankCode: String(dedicatedAccount.bank?.id ?? ""),
        status: dedicatedAccount.assigned
          ? BankAccountStatus.ACTIVE
          : BankAccountStatus.INACTIVE,
        details: { customer, dedicatedAccount },
      };
    }
    default:
      throw new RouteError(
        `Unsupported bank account provider: ${provider}`,
        400,
      );
  }
}
