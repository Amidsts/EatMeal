import { DataSource } from "typeorm";
import appConfig from "configs";
import createLogger, { ModuleType } from "utils/logger";
import { AppDataSource } from "./datasource";

const logger = createLogger(ModuleType.Model, "DB_CONNECTION");
const { environment } = appConfig;

let connection: DataSource;

export async function closeDbConnection(): Promise<void> {
  if (connection && connection.isInitialized) {
    return connection.destroy();
  }
}

export async function createDbConnection(): Promise<DataSource> {
  try {
    await closeDbConnection();

    connection = await AppDataSource.initialize();
    logger.info(
      `Connected to eatMeal database in ${environment} environment`,
      {},
    );
    return connection;
  } catch (error: any) {
    logger.error(
      `Error connecting to eatMeal database in ${environment} environment`,
      {
        reason: error.message,
        error,
      },
    );
    throw error;
  }
}
