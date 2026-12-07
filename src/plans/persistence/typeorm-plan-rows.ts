import { restorePlanValue } from "@arcanetech/privacy-sdk-automatization-plan";
import {
  PlanNotFoundError,
  type FeeQuote,
  type InitialQuotes,
  type PlanCancellation,
  type PlanDocuments,
  type PlanRegistry,
  type StepTimes,
} from "@arcanetech/privacy-sdk-automatization-service";
import type { DataSource } from "typeorm";
import { jsonReady, planFromBody } from "../json-plan.js";

export function jsonParameter(value: unknown): string {
  return JSON.stringify(jsonReady(value));
}

export async function planColumn<T>(
  dataSource: DataSource,
  id: string,
  column: string,
): Promise<T> {
  const rows = await dataSource.query<Record<string, T>[]>(
    `SELECT ${column} AS value FROM plans WHERE id = $1`,
    [id],
  );
  const row = rows[0];
  if (row === undefined) {
    throw new PlanNotFoundError();
  }
  return row.value as T;
}

export function typeOrmPlanRegistry(dataSource: DataSource): PlanRegistry {
  return {
    async allocateId() {
      const rows = await dataSource.query<{ next: string }[]>(
        "SELECT nextval('plan_ids')::text AS next",
      );
      return `plan-${rows[0]?.next ?? "0"}`;
    },
    async ids() {
      const rows = await dataSource.query<{ id: string }[]>(
        "SELECT id FROM plans ORDER BY length(id), id",
      );
      return rows.map((row) => row.id);
    },
  };
}

export function typeOrmPlanDocuments(dataSource: DataSource): PlanDocuments {
  return {
    async savePlan(id, plan) {
      await dataSource.query(
        `INSERT INTO plans (id, document, confirmed_at, executed_at, cancelled, prepared_deposits)
         VALUES ($1, $2, 0, '{}', false, '[]')
         ON CONFLICT (id) DO UPDATE SET document = EXCLUDED.document`,
        [id, jsonParameter(plan)],
      );
    },
    async read(id) {
      return planFromBody(await planColumn<unknown>(dataSource, id, "document"));
    },
  };
}

export function typeOrmStepTimes(dataSource: DataSource): StepTimes {
  return {
    async start(id, confirmedAt) {
      await dataSource.query("UPDATE plans SET confirmed_at = $2 WHERE id = $1", [
        id,
        confirmedAt.toString(),
      ]);
    },
    async confirmedAt(id) {
      return BigInt(await planColumn<string>(dataSource, id, "confirmed_at"));
    },
    async executedAt(id, stepKey) {
      const executed = await planColumn<Record<string, string>>(dataSource, id, "executed_at");
      const at = executed[stepKey];
      return at === undefined ? undefined : BigInt(at);
    },
    async rememberExecutedAt(id, stepKey, at) {
      await dataSource.query(
        `UPDATE plans SET executed_at = executed_at || jsonb_build_object($2::text, $3::text)
         WHERE id = $1 AND NOT executed_at ? $2`,
        [id, stepKey, at.toString()],
      );
    },
  };
}

export function typeOrmInitialQuotes(dataSource: DataSource): InitialQuotes {
  return {
    async acceptedInitialQuote(id) {
      const quote = await planColumn<unknown>(dataSource, id, "accepted_initial_quote");
      return quote === null ? undefined : (restorePlanValue(quote) as FeeQuote);
    },
    async recordAcceptedInitialQuote(id, quote) {
      await dataSource.query(
        `UPDATE plans SET accepted_initial_quote = $2
         WHERE id = $1 AND accepted_initial_quote IS NULL`,
        [id, jsonParameter(quote)],
      );
    },
  };
}

export function typeOrmPlanCancellation(dataSource: DataSource): PlanCancellation {
  return {
    async isCancelled(id) {
      const rows = await dataSource.query<{ cancelled: boolean }[]>(
        "SELECT cancelled FROM plans WHERE id = $1",
        [id],
      );
      return rows[0]?.cancelled ?? false;
    },
    async cancel(id) {
      await dataSource.query("UPDATE plans SET cancelled = true WHERE id = $1", [id]);
    },
  };
}
