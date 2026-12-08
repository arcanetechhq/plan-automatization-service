import { mkdir, rename, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  PrivacyPoolSDK,
  bundledCircuitFileNames,
  resolveZkCircuitConfig,
  zkArtifactFileUrl,
} from "@arcanetech/stellar-privacy-pool-zk-sdk";

export function zkArtifactDirectory(nonce: bigint, configured: string): string {
  const explicit = configured.trim();
  if (explicit.length > 0) {
    return explicit;
  }
  return path.join(tmpdir(), "plan-zk-artifacts", nonce.toString());
}

export async function prepareZkArtifacts(
  nonce: bigint,
  dir: string,
  configured: string,
): Promise<void> {
  if (configured.trim().length > 0) {
    return;
  }
  const resolved = resolveZkCircuitConfig(undefined, nonce);
  if (!("circuit" in resolved.config)) {
    throw new Error(`No bundled circuit for ZK nonce ${nonce.toString()}`);
  }
  const names = bundledCircuitFileNames(resolved.config.circuit);
  const files = [
    names.graphFileName,
    names.r1csFileName,
    names.provingKeyFileName,
  ];
  await mkdir(dir, { recursive: true });
  await Promise.all(files.map((file) => ensureFile(dir, file)));
}

export async function warmProver(
  nonce: bigint,
  artifactDir: string,
): Promise<void> {
  const sdk = await PrivacyPoolSDK.init({
    zkConfigNonce: nonce,
    zkArtifactBaseUrl: artifactDir,
  });
  const ready = (sdk as { whenReady?: () => Promise<void> }).whenReady;
  if (ready !== undefined) {
    await ready.call(sdk);
  }
}

async function ensureFile(dir: string, file: string): Promise<void> {
  const target = path.join(dir, file);
  try {
    const info = await stat(target);
    if (info.size > 0) {
      return;
    }
  } catch (error) {
    const code =
      error !== null && typeof error === "object" && "code" in error
        ? error.code
        : undefined;
    if (code !== "ENOENT") {
      throw error;
    }
  }
  const response = await fetch(zkArtifactFileUrl(file));
  if (!response.ok) {
    throw new Error(
      `Failed to fetch ZK artifact ${file}: ${String(response.status)}`,
    );
  }
  const partial = `${target}.partial`;
  await writeFile(partial, Buffer.from(await response.arrayBuffer()));
  await rename(partial, target);
}
