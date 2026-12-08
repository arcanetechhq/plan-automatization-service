import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  createDerivedNoteOwnership,
  systemClock,
  type ConfirmDependencies,
  type CurrentRoot,
  type DepositSigning,
  type DepositToSignDependencies,
  type FeeQuotes,
  type FreshScalars,
  type Inspection,
  type NoteDeriver,
  type PlanStore,
  type PoolSubmission,
  type Presence,
  type Proofs,
  type StepPorts,
  type TransactInvocation,
} from "@arcanetech/privacy-sdk-automatization-service";
import {
  createKytFeeQuotes,
  createSorobanPoolReader,
  createStellarNoteDeriver,
  createStellarStepTransactions,
  type StellarKytAccess,
  type StellarServiceNetwork,
} from "@arcanetech/privacy-sdk-automatization-service/stellar";
import {
  createInMemoryPool,
  inMemoryNoteDeriver,
} from "@arcanetech/privacy-sdk-automatization-service/testing";
import type { Environment } from "../../config/environment.js";
import { registryOwnerHook } from "./network/register-owner.js";
import {
  prepareZkArtifacts,
  warmProver,
  zkArtifactDirectory,
} from "./zk-artifacts.js";

export interface StandPorts {
  readonly notes: NoteDeriver;
  readonly confirm: ConfirmDependencies;
  readonly steps: StepPorts & { readonly store: PlanStore };
  readonly signing: DepositToSignDependencies;
  readonly ready: Promise<void>;
  setDepositor(account: string): void;
  clear(): void;
}

interface PoolPorts {
  readonly serviceAccount: string;
  readonly notes: NoteDeriver;
  readonly currentRoot: CurrentRoot;
  readonly presence: Presence;
  readonly feeQuotes: FeeQuotes;
  readonly freshScalars: FreshScalars;
  readonly proofs: Proofs;
  readonly inspection: Inspection;
  readonly pool: PoolSubmission;
  readonly depositSigning: DepositSigning;
  readonly ready: Promise<void>;
  setDepositor(account: string): void;
  clear(): void;
}

export async function createStandPorts(
  environment: Environment,
  store: PlanStore,
  noteSalt: string,
  warm = true,
): Promise<StandPorts> {
  const ports =
    environment.SOROBAN_RPC_URL.length === 0
      ? offlinePorts(environment, store)
      : await networkPorts(environment, store, noteSalt, warm);
  return assemble(environment, store, ports);
}

function assemble(
  environment: Environment,
  store: PlanStore,
  ports: PoolPorts,
): StandPorts {
  const shared = {
    serviceAccount: ports.serviceAccount,
    clock: systemClock,
    currentRoot: ports.currentRoot,
    feeQuotes: ports.feeQuotes,
    proofs: ports.proofs,
    inspection: retryingInspection(ports),
    pool: ports.pool,
    presence: ports.presence,
    freshScalars: ports.freshScalars,
  };
  return {
    notes: ports.notes,
    confirm: {
      ...shared,
      serviceScalar: environment.SERVICE_SCALAR,
      noteOwnership: createDerivedNoteOwnership(
        ports.notes,
        environment.SERVICE_SCALAR,
      ),
      store,
    },
    steps: { ...shared, store },
    signing: { ...shared, depositSigning: ports.depositSigning, store },
    ready: ports.ready,
    setDepositor: (account) => ports.setDepositor(account),
    clear: () => ports.clear(),
  };
}

function retryingInspection(ports: PoolPorts): Inspection {
  return {
    async inspect(invocation) {
      const decision = await ports.inspection.inspect(invocation);
      if (decision !== "refuse") {
        return decision;
      }
      const reason = await refusalReason(ports, invocation);
      ports.clear();
      throw new Error(reason);
    },
  };
}

async function refusalReason(
  ports: PoolPorts,
  invocation: TransactInvocation,
): Promise<string> {
  try {
    await ports.depositSigning.authEntries(invocation);
  } catch (error) {
    if (error instanceof Error && error.message.length > 0) {
      return error.message;
    }
  }
  return "The pool step proof was refused";
}

function offlinePorts(environment: Environment, store: PlanStore): PoolPorts {
  const pool = createInMemoryPool(store, {
    poolId: environment.SERVICE_POOL,
    feeQuote: { amount: 1n, collector: "stand-fee-collector" },
  });
  return {
    ...pool,
    serviceAccount: environment.SERVICE_ACCOUNT,
    notes: inMemoryNoteDeriver,
    ready: Promise.resolve(),
    setDepositor() {},
  };
}

async function networkPorts(
  environment: Environment,
  store: PlanStore,
  noteSalt: string,
  warm: boolean,
): Promise<PoolPorts> {
  const network: StellarServiceNetwork = {
    rpcUrl: environment.SOROBAN_RPC_URL,
    networkPassphrase: environment.NETWORK_PASSPHRASE,
    poolContract: environment.SERVICE_POOL,
    registryContract: environment.PRIVATE_ADDRESS_REGISTRY,
    applicationId: environment.SERVICE_APPLICATION_ID,
  };
  const kyt: StellarKytAccess = {
    apiBaseUrl: environment.KYT_API_BASE,
    passageRegistryContract: environment.KYT_REGISTRY,
    ...(environment.KYT_INSPECT_TOKEN.length === 0
      ? {}
      : { inspectAuthorization: environment.KYT_INSPECT_TOKEN }),
  };
  const nonce = BigInt(environment.ZK_CONFIG_NONCE);
  const artifactDir = zkArtifactDirectory(
    nonce,
    environment.ZK_ARTIFACT_BASE_URL,
  );
  const notes = await createStellarNoteDeriver({
    sdkWasm: await readZkSdkWasm(),
    serviceSecretSeed: environment.SERVICE_SCALAR,
    noteSalt,
    assetContract: environment.SERVICE_ASSET,
    applicationId: environment.SERVICE_APPLICATION_ID,
  });
  const reader = createSorobanPoolReader({ network, store });
  const owners =
    environment.PRIVATE_ADDRESS_REGISTRY.length === 0
      ? undefined
      : registryOwnerHook({
          rpcUrl: environment.SOROBAN_RPC_URL,
          passphrase: environment.NETWORK_PASSPHRASE,
          registry: environment.PRIVATE_ADDRESS_REGISTRY,
          serviceAccount: environment.SERVICE_ACCOUNT,
          serviceSecret: environment.SERVICE_ACCOUNT_SECRET,
          serviceSeed: environment.SERVICE_SCALAR,
        });
  const transactions = createStellarStepTransactions({
    network,
    kyt,
    serviceSecret: environment.SERVICE_ACCOUNT_SECRET,
    notes,
    reader,
    auditPublicKey: environment.AUDIT_PUBLIC_KEY,
    zkConfigNonce: nonce,
    zkArtifactBaseUrl: artifactDir,
    ...(owners === undefined ? {} : { ensureNoteOwners: owners }),
  });
  const ready = warm
    ? prepareZkArtifacts(nonce, artifactDir, environment.ZK_ARTIFACT_BASE_URL)
        .then(() =>
          Promise.all([
            warmProver(nonce, artifactDir),
            owners?.({ service: notes.servicePublicKey }) ?? Promise.resolve(),
          ]),
        )
        .then(() => undefined)
    : Promise.resolve();
  return {
    ...transactions,
    notes,
    currentRoot: reader.currentRoot,
    presence: reader.presence,
    feeQuotes: createKytFeeQuotes({
      network,
      kyt,
      assetContract: environment.SERVICE_ASSET,
    }),
    setDepositor: (account) => transactions.setDepositor(account),
    clear() {
      transactions.clear();
      reader.forget();
    },
    ready,
  };
}

async function readZkSdkWasm(): Promise<Buffer> {
  return readFile(
    fileURLToPath(
      import.meta.resolve("@arcanetech/stellar-privacy-pool-zk-sdk/sdk.wasm"),
    ),
  );
}
