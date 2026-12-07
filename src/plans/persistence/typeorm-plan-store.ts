import {
  composePlanStore,
  type PlanStore,
} from "@arcanetech/privacy-sdk-automatization-service";
import type { DataSource } from "typeorm";
import {
  typeOrmDepositMaterial,
  typeOrmUnspentNotes,
} from "./typeorm-plan-material.js";
import {
  typeOrmInitialQuotes,
  typeOrmPlanCancellation,
  typeOrmPlanDocuments,
  typeOrmPlanRegistry,
  typeOrmStepTimes,
} from "./typeorm-plan-rows.js";

export function createTypeOrmPlanStore(dataSource: DataSource): PlanStore {
  return composePlanStore({
    registry: typeOrmPlanRegistry(dataSource),
    documents: typeOrmPlanDocuments(dataSource),
    times: typeOrmStepTimes(dataSource),
    quotes: typeOrmInitialQuotes(dataSource),
    cancellation: typeOrmPlanCancellation(dataSource),
    deposits: typeOrmDepositMaterial(dataSource),
    unspentNotes: typeOrmUnspentNotes(dataSource),
  });
}

export async function wipePlans(dataSource: DataSource): Promise<void> {
  await dataSource.query("DELETE FROM plan_material");
  await dataSource.query("DELETE FROM plans");
}
