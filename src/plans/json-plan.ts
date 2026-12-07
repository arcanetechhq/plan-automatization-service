import {
  planToJson,
  restorePlanValue,
  type Plan,
} from "@arcanetech/privacy-sdk-automatization-plan";

export const jsonReady = planToJson;

export function planFromBody(value: unknown): Plan {
  return restorePlanValue(value) as Plan;
}
