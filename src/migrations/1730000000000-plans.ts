import type { MigrationInterface, QueryRunner } from "typeorm";

export class Plans1730000000000 implements MigrationInterface {
  name = "Plans1730000000000";

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE plans (
        id text PRIMARY KEY,
        document jsonb NOT NULL,
        confirmed_at numeric NOT NULL,
        executed_at jsonb NOT NULL,
        accepted_initial_quote jsonb,
        cancelled boolean NOT NULL,
        prepared_deposits jsonb NOT NULL
      )
    `);
    await queryRunner.query(`
      CREATE TABLE plan_material (
        plan_id text PRIMARY KEY REFERENCES plans (id),
        deposit_authorizations jsonb NOT NULL,
        unspent_notes jsonb NOT NULL
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("DROP TABLE plan_material");
    await queryRunner.query("DROP TABLE plans");
  }
}
