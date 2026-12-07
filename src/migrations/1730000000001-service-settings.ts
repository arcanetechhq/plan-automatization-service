import { randomBytes } from "node:crypto";
import type { MigrationInterface, QueryRunner } from "typeorm";

export class ServiceSettings1730000000001 implements MigrationInterface {
  name = "ServiceSettings1730000000001";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE service_settings (
        key text PRIMARY KEY,
        value text NOT NULL
      )
    `);
    await queryRunner.query(
      "INSERT INTO service_settings (key, value) VALUES ('note_salt', $1)",
      [randomBytes(16).toString("hex")],
    );
    await queryRunner.query("CREATE SEQUENCE plan_ids");
    await queryRunner.query(`
      SELECT setval(
        'plan_ids',
        COALESCE(MAX(substring(id FROM '^plan-([0-9]+)$')::bigint), 0) + 1,
        false
      )
      FROM plans
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("DROP SEQUENCE plan_ids");
    await queryRunner.query("DROP TABLE service_settings");
  }
}
