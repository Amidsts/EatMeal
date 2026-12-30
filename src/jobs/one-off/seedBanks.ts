import { PAYSTACK_BASE_URL } from "controllers/paystack/client";
import {
  PaystackBank,
  PaystackResponse,
} from "controllers/paystack/types_paystack";
import { BankEntity } from "models/banks/banks.entity";
import { closeDbConnection, createDbConnection } from "models/dbConnection";
import * as helpers from "utils/helpers";
import createLogger, { ModuleType } from "utils/logger";
import { Country } from "utils/types";

const logger = createLogger(ModuleType.Job, "SeedBanks");

export async function seedBanks() {
  const response = await helpers.axiosApi<PaystackResponse<PaystackBank[]>>(
    `${PAYSTACK_BASE_URL}/bank?country=nigeria&currency=NGN`,
    "get",
  );
  if (!response.status || !response.data?.length) {
    throw new Error(`paystack returned no banks: ${response.message}`);
  }

  await BankEntity.createQueryBuilder()
    .insert()
    .values(
      response.data.map(({ name, code }) => ({
        name: name.trim(),
        code,
        country: Country.NG,
      })),
    )
    .orIgnore()
    .execute();

  logger.info("banks seed done", {
    fetched: response.data.length,
    total: await BankEntity.countBy({ country: Country.NG }),
  });
}

if (require.main === module) {
  (async () => {
    await createDbConnection();
    await seedBanks();
    await closeDbConnection();
  })().catch(async (error) => {
    logger.error("banks seed failed", { error: error.message });
    await closeDbConnection();
    process.exit(1);
  });
}
