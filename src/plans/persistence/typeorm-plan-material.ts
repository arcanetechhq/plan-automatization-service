import { restorePlanValue } from "@arcanetech/privacy-sdk-automatization-plan";
import type {
  DepositAuthorization,
  DepositMaterial,
  PreparedDeposit,
  StepPlace,
  StoredUnspentNote,
  UnspentNoteStore,
} from "@arcanetech/privacy-sdk-automatization-service";
import type { DataSource } from "typeorm";
import { jsonParameter, planColumn } from "./typeorm-plan-rows.js";

type MaterialColumn = "deposit_authorizations" | "unspent_notes";

async function appendMaterial(
  dataSource: DataSource,
  id: string,
  column: MaterialColumn,
  value: unknown,
): Promise<void> {
  await dataSource.query(
    `INSERT INTO plan_material (plan_id, deposit_authorizations, unspent_notes)
     VALUES ($1, '[]', '[]')
     ON CONFLICT (plan_id) DO NOTHING`,
    [id],
  );
  await dataSource.query(
    `UPDATE plan_material SET ${column} = ${column} || jsonb_build_array($2::jsonb)
     WHERE plan_id = $1`,
    [id, jsonParameter(value)],
  );
}

async function readMaterial<T>(
  dataSource: DataSource,
  id: string,
  column: MaterialColumn,
): Promise<T[]> {
  const rows = await dataSource.query<{ value: unknown[] }[]>(
    `SELECT ${column} AS value FROM plan_material WHERE plan_id = $1`,
    [id],
  );
  return restorePlanValue(rows[0]?.value ?? []) as T[];
}

async function preparedDeposits(dataSource: DataSource, id: string): Promise<PreparedDeposit[]> {
  return restorePlanValue(
    await planColumn<unknown[]>(dataSource, id, "prepared_deposits"),
  ) as PreparedDeposit[];
}

function samePlace(left: StepPlace, right: StepPlace): boolean {
  return left.rowIndex === right.rowIndex && left.role === right.role;
}

export function typeOrmDepositMaterial(dataSource: DataSource): DepositMaterial {
  return {
    addDepositAuthorization(id, authorization) {
      return appendMaterial(dataSource, id, "deposit_authorizations", authorization);
    },
    depositAuthorizations(id) {
      return readMaterial<DepositAuthorization>(dataSource, id, "deposit_authorizations");
    },
    async savePreparedDeposit(id, prepared) {
      const kept = (await preparedDeposits(dataSource, id)).filter(
        (existing) => !samePlace(existing.step, prepared.step),
      );
      await dataSource.query("UPDATE plans SET prepared_deposits = $2 WHERE id = $1", [
        id,
        jsonParameter([...kept, prepared]),
      ]);
    },
    async preparedDeposit(id, step) {
      return (await preparedDeposits(dataSource, id)).find((prepared) =>
        samePlace(prepared.step, step),
      );
    },
    async discard(id) {
      await dataSource.query("UPDATE plans SET prepared_deposits = '[]' WHERE id = $1", [id]);
      await dataSource.query(
        "UPDATE plan_material SET deposit_authorizations = '[]' WHERE plan_id = $1",
        [id],
      );
    },
  };
}

export function typeOrmUnspentNotes(dataSource: DataSource): UnspentNoteStore {
  return {
    addUnspentNote(id, note) {
      return appendMaterial(dataSource, id, "unspent_notes", note);
    },
    unspentNotes(id) {
      return readMaterial<StoredUnspentNote>(dataSource, id, "unspent_notes");
    },
  };
}
