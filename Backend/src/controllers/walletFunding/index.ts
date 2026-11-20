import { v4 as uuidv4 } from "uuid";
import { RouteError } from "configs/errors";
import { acquireRedlock, releaseRedlock } from "configs/redlock";
import { getUser } from "controllers/auth/util_auth";
import { getProviderHandler } from "controllers/providers";
import { PaymentMethod } from "models/walletFunding/wallet_funding.types";
import createLogger, { ModuleType } from "utils/logger";
import { errors } from "utils/errors";
import { Currency } from "utils/types";
import { InitiateWalletFundingPayload } from "./types_walletfunding";

const logger = createLogger(ModuleType.Controller, "WALLET_FUNDING");

const WALLET_FUNDING_INIT_LOCK_MS = 30_000;

/**
 * card/USSD funding, app-initiated. Nothing is credited here; this only
 * starts the payment, the webhook is the sole source of truth for success.
 */
export async function initiateWalletFunding({
  userId,
  amount,
  paymentMethod,
  idempotencyKey,
}: InitiateWalletFundingPayload): Promise<{
  reference: string;
  authorizationUrl: string | null;
}> {
  if (paymentMethod === PaymentMethod.BANK_TRANSFER) {
    throw new RouteError(
      "Bank transfer funding happens by transferring directly to your Nuban.",
      400,
    );
  }

  const { acquiredRedlock, lockExists } = await acquireRedlock(
    `wallet_funding_init:${userId}`,
    WALLET_FUNDING_INIT_LOCK_MS,
  );
  if (lockExists) {
    throw new RouteError(errors.WALLET_FUNDING_IN_PROGRESS, 400);
  }

  try {
    const user = await getUser(userId);
    const { provider, handler } = await getProviderHandler();
    const wallet = await handler.createWallet(user);
    const reference = idempotencyKey ?? `fund_${uuidv4()}`;

    const result = await handler.initializeTransaction({
      userId,
      email: user.email,
      amount,
      currency: wallet.balance.currency as Currency,
      paymentMethod,
      reference,
    });

    logger.info("wallet funding initiated", { userId, reference, provider });
    return result;
  } finally {
    await releaseRedlock(acquiredRedlock);
  }
}
