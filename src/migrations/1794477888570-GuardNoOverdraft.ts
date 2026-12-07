import { MigrationInterface, QueryRunner } from "typeorm";

export class GuardNoOverdraft1794477888570 implements MigrationInterface {
  name = "GuardNoOverdraft1794477888570";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION guard_no_overdraft() RETURNS trigger AS $$
      BEGIN
        IF NEW.balance < 0 AND NEW.user_id NOT LIKE 'base_%' THEN
          RAISE EXCEPTION 'account_balances(%, %) would go negative: %', NEW.user_id, NEW.currency, NEW.balance;
        END IF;
        RETURN NEW;
      END $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      CREATE TRIGGER account_balances_no_overdraft
        BEFORE INSERT OR UPDATE OF balance ON account_balances
        FOR EACH ROW EXECUTE FUNCTION guard_no_overdraft();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS account_balances_no_overdraft ON account_balances;`,
    );

    await queryRunner.query(`DROP FUNCTION IF EXISTS guard_no_overdraft();`);
  }
}
