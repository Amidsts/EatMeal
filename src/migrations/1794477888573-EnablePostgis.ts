import { MigrationInterface, QueryRunner } from "typeorm";

export class EnablePostgis1794477888573 implements MigrationInterface {
  name = "EnablePostgis1794477888573";

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS postgis;`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP EXTENSION IF EXISTS postgis;`);
  }
}
