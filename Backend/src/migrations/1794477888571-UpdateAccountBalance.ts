import { MigrationInterface, QueryRunner } from "typeorm";

export class UpdateAccountBalance1794477888571 implements MigrationInterface {
  name = "UpdateAccountBalance1794477888571";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION update_account_balance() RETURNS trigger AS $$
      BEGIN
        INSERT INTO account_balances (user_id, currency, balance)
        VALUES (NEW.user_id, NEW.currency, NEW.amount)
        ON CONFLICT (user_id, currency)
        DO UPDATE SET balance = account_balances.balance + NEW.amount;
        RETURN NEW;
      END $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      CREATE TRIGGER trg_update_account_balance
        AFTER INSERT ON ledger_entries
        FOR EACH ROW EXECUTE FUNCTION update_account_balance();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS trg_update_account_balance ON ledger_entries;`,
    );
    await queryRunner.query(
      `DROP FUNCTION IF EXISTS update_account_balance();`,
    );
  }
}
