import { PostgresConnectionOptions } from "typeorm/driver/postgres/PostgresConnectionOptions";
import { AppDataSource } from "models/datasource";

const { url } = AppDataSource.options as PostgresConnectionOptions;
const databaseName = new URL(url!).pathname.slice(1);
if (!databaseName.endsWith("_test")) {
  throw new Error(
    `Refusing to run DB tests against "${databaseName}": database name must end with _test`,
  );
}

export const mochaHooks = {
  async beforeAll(this: Mocha.Context) {
    this.timeout(30_000);
    AppDataSource.setOptions({ ssl: false });

    await AppDataSource.initialize();
    await AppDataSource.query(`CREATE EXTENSION IF NOT EXISTS postgis`);
    await AppDataSource.synchronize(true);
    await AppDataSource.runMigrations();
  },

  async afterEach() {
    const tables = AppDataSource.entityMetadatas
      .map((metadata) => `"${metadata.tableName}"`)
      .join(", ");
    await AppDataSource.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
  },

  async afterAll() {
    if (AppDataSource.isInitialized) await AppDataSource.destroy();
  },
};
