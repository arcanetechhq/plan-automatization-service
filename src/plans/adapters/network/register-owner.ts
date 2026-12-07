import { createHash } from "node:crypto";
import {
  Account,
  Address,
  Contract,
  Keypair,
  TransactionBuilder,
  authorizeEntry,
  rpc,
  xdr,
} from "@stellar/stellar-sdk";
import type { NoteOwners } from "@arcanetech/privacy-sdk-automatization-service/stellar";

export interface RegistryOwnerConfig {
  readonly rpcUrl: string;
  readonly passphrase: string;
  readonly registry: string;
  readonly serviceAccount: string;
  readonly serviceSecret: string;
  readonly serviceSeed: string;
}

type RegistryRequest = Omit<RegistryOwnerConfig, "registry" | "serviceSeed">;

const registered = new Set<string>();

export function registryOwnerHook(
  config: RegistryOwnerConfig,
): (owners: NoteOwners) => Promise<void> {
  return async (owners) => {
    await ensureRegistered({
      request: config,
      registry: config.registry,
      owner: registryOwner(config.serviceSeed),
      publicKey: owners.service,
    });
    const unspent = owners.unspent;
    if (
      unspent !== undefined &&
      (unspent.publicKey[0] !== owners.service[0] ||
        unspent.publicKey[1] !== owners.service[1])
    ) {
      await ensureRegistered({
        request: config,
        registry: config.registry,
        owner: registryOwner(unspent.scalar),
        publicKey: unspent.publicKey,
      });
    }
  };
}

function registryOwner(label: string): Keypair {
  return Keypair.fromRawEd25519Seed(
    createHash("sha256").update(`registry-owner\0${label}`).digest(),
  );
}

async function ensureRegistered(input: {
  request: RegistryRequest;
  registry: string;
  owner: Keypair;
  publicKey: readonly [string, string];
}): Promise<void> {
  const key = `${input.publicKey[0]}:${input.publicKey[1]}`;
  if (registered.has(key)) {
    return;
  }
  const existing = await lookupOwner(input.request, input.registry, input.publicKey);
  if (existing === input.owner.publicKey()) {
    registered.add(key);
    return;
  }
  if (existing !== undefined) {
    throw new Error("Private address is registered to another account");
  }
  await fundOwner(input.owner.publicKey());
  await register(input);
  registered.add(key);
}

async function lookupOwner(
  request: RegistryRequest,
  registry: string,
  publicKey: readonly [string, string],
): Promise<string | undefined> {
  const value = await simulate(
    request,
    registry,
    "get_owner_by_public_key",
    [xdr.ScVal.scvBytes(fieldBytes(publicKey[0])), xdr.ScVal.scvBytes(fieldBytes(publicKey[1]))],
  );
  if (value.switch() === xdr.ScValType.scvVoid()) {
    return undefined;
  }
  if (value.switch() === xdr.ScValType.scvAddress()) {
    return Address.fromScVal(value).toString();
  }
  throw new Error("Registry owner lookup returned an unexpected value");
}

async function register(input: {
  request: RegistryRequest;
  registry: string;
  owner: Keypair;
  publicKey: readonly [string, string];
}): Promise<void> {
  const server = new rpc.Server(input.request.rpcUrl, { allowHttp: true });
  const loaded = await server.getAccount(input.request.serviceAccount);
  const source = new Account(input.request.serviceAccount, loaded.sequenceNumber());
  const transaction = new TransactionBuilder(source, {
    fee: "10000000",
    networkPassphrase: input.request.passphrase,
  })
    .addOperation(
      new Contract(input.registry).call(
        "register_private_address",
        new Address(input.owner.publicKey()).toScVal(),
        xdr.ScVal.scvBytes(fieldBytes(input.publicKey[0])),
        xdr.ScVal.scvBytes(fieldBytes(input.publicKey[1])),
      ),
    )
    .setTimeout(300)
    .build();
  const simulated = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulated) || simulated.result === undefined) {
    throw new Error(
      rpc.Api.isSimulationError(simulated)
        ? simulated.error
        : "Private address registration did not simulate",
    );
  }
  const auth = [];
  for (const entry of simulated.result.auth) {
    const credentials = entry.credentials();
    if (credentials.switch() !== xdr.SorobanCredentialsType.sorobanCredentialsAddress()) {
      auth.push(entry);
      continue;
    }
    const signer = Address.fromScAddress(credentials.address().address()).toString();
    if (signer !== input.owner.publicKey()) {
      auth.push(entry);
      continue;
    }
    const expiration = credentials.address().signatureExpirationLedger();
    auth.push(
      await authorizeEntry(
        entry,
        input.owner,
        expiration > 0 ? expiration : simulated.latestLedger + 60,
        input.request.passphrase,
      ),
    );
  }
  simulated.result.auth = auth;
  const assembled = rpc.assembleTransaction(transaction, simulated).build();
  assembled.sign(Keypair.fromSecret(input.request.serviceSecret));
  const sent = await server.sendTransaction(assembled);
  if (sent.status === "ERROR" || sent.hash.length === 0) {
    throw new Error("Private address registration was rejected");
  }
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const status = await server.getTransaction(sent.hash);
    if (status.status === "SUCCESS") {
      return;
    }
    if (status.status === "FAILED") {
      const result = "resultXdr" in status ? String(status.resultXdr) : "";
      throw new Error(`Private address registration failed ${result}`);
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 1000);
    });
  }
  throw new Error("Private address registration timed out");
}

async function simulate(
  request: RegistryRequest,
  contract: string,
  method: string,
  args: xdr.ScVal[],
): Promise<xdr.ScVal> {
  const server = new rpc.Server(request.rpcUrl, { allowHttp: true });
  const source = new Account(Keypair.random().publicKey(), "0");
  const transaction = new TransactionBuilder(source, {
    fee: "100",
    networkPassphrase: request.passphrase,
  })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(30)
    .build();
  const simulated = await server.simulateTransaction(transaction);
  if (rpc.Api.isSimulationError(simulated) || simulated.result === undefined) {
    throw new Error(`Registry ${method} simulation failed`);
  }
  return simulated.result.retval;
}

async function fundOwner(account: string): Promise<void> {
  const horizon = await fetch(`https://horizon-testnet.stellar.org/accounts/${account}`);
  if (horizon.ok) {
    return;
  }
  const funded = await fetch(
    `https://friendbot.stellar.org/?addr=${encodeURIComponent(account)}`,
  );
  if (!funded.ok) {
    throw new Error("Could not fund the private-address owner");
  }
}

function fieldBytes(decimal: string): Buffer {
  return Buffer.from(BigInt(decimal).toString(16).padStart(64, "0"), "hex");
}
