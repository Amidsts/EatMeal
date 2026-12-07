import { MigrationInterface, QueryRunner } from "typeorm";

export class ForbidMutation1794477888572 implements MigrationInterface {
  name = "ForbidMutation1794477888572";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $$
      BEGIN
        RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
      END $$ LANGUAGE plpgsql;
    `);

    await queryRunner.query(`
      CREATE TRIGGER ledger_entries_immutable
        BEFORE UPDATE OR DELETE ON ledger_entries
        FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TRIGGER IF EXISTS ledger_entries_immutable ON ledger_entries;`,
    );
    await queryRunner.query(`DROP FUNCTION IF EXISTS forbid_mutation();`);
  }
}
