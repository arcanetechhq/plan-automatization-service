import { parentPort } from "node:worker_threads";
import {
  restorePlanValue,
  type Plan,
} from "@arcanetech/privacy-sdk-automatization-plan";
import { readEnvironment } from "../config/environment.js";
import { connectDatabase } from "../database.js";
import { PlansService } from "./plans.service.js";
import type {
  ProofCommand,
  ProofEnvelope,
  ProofReply,
} from "./proof-protocol.js";

const port = parentPort;
if (port === null) {
  throw new Error("Proof worker requires a parent port");
}

const queued: ProofEnvelope[] = [];
let service: PlansService | undefined;
let failed = "";
let chain = Promise.resolve();

port.on("message", (envelope: ProofEnvelope) => {
  if (service === undefined && failed.length === 0) {
    queued.push(envelope);
    return;
  }
  chain = chain.then(() => dispatch(envelope));
});

try {
  service = await PlansService.postgres(
    readEnvironment(),
    await connectDatabase(readEnvironment()),
    "proof",
  );
  const waiting = queued.splice(0);
  for (const envelope of waiting) {
    chain = chain.then(() => dispatch(envelope));
  }
} catch (error) {
  failed =
    error instanceof Error ? error.message : "Proof worker failed to start";
  for (const envelope of queued.splice(0)) {
    reply({ id: envelope.id, ok: false, reason: failed });
  }
}

async function dispatch(envelope: ProofEnvelope): Promise<void> {
  if (service === undefined) {
    reply({
      id: envelope.id,
      ok: false,
      reason: failed || "Proof worker stopped",
    });
    return;
  }
  try {
    reply({
      id: envelope.id,
      ok: true,
      result: await run(service, restoreCommand(envelope.command)),
    });
  } catch (error) {
    reply({
      id: envelope.id,
      ok: false,
      reason: error instanceof Error ? error.message : "Proof failed",
    });
  }
}

async function run(
  plans: PlansService,
  command: ProofCommand,
): Promise<unknown> {
  switch (command.kind) {
    case "initial":
      return plans.proveInitial(command.plan, command.depositor);
    case "deposit":
      return plans.proveDeposit(command.planId, command.depositor);
    case "confirm":
      return plans.confirmPlan(
        command.plan,
        command.authorization,
        command.depositor,
      );
    case "authorize":
      await plans.authorize(
        command.planId,
        command.authorization,
        command.depositor,
      );
      return null;
    case "submit-next":
      await plans.submitNext(command.planId);
      return null;
    case "run-due":
      await plans.runDue();
      return null;
    case "reset":
      await plans.reset();
      return null;
    default:
      throw new Error("Unknown proof command");
  }
}

function restoreCommand(command: ProofCommand): ProofCommand {
  if (command.kind === "initial" || command.kind === "confirm") {
    return { ...command, plan: restorePlanValue(command.plan) as Plan };
  }
  return command;
}

function reply(message: ProofReply): void {
  port?.postMessage(message);
}
