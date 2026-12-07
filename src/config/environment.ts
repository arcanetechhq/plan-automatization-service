import { z } from "zod";

const environmentSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5196),
  SERVICE_POOL: z.string().trim().min(1),
  SERVICE_ACCOUNT: z.string().trim().min(1),
  SERVICE_SCALAR: z.string().trim().min(1),
  FREE_TOKEN_FLOOR: z.string().regex(/^\d+$/),
  STANDARD_INTERVAL: z.string().regex(/^\d+$/),
  DATABASE_URL: z.string().trim().min(1),
  DATABASE_CERT: z.string().trim().default(""),
  SOROBAN_RPC_URL: z.string().trim().default(""),
  NETWORK_PASSPHRASE: z
    .string()
    .trim()
    .default("Test SDF Network ; September 2015"),
  SERVICE_ASSET: z.string().trim().default(""),
  SERVICE_APPLICATION_ID: z
    .string()
    .trim()
    .default("")
    .refine((value) => value.length === 0 || /^\d+$/u.test(value), {
      error:
        "SERVICE_APPLICATION_ID must be association.audit_id (a decimal field element), not a UUID",
    }),
  AUDIT_PUBLIC_KEY: z.string().trim().default(""),
  KYT_REGISTRY: z.string().trim().default(""),
  PRIVATE_ADDRESS_REGISTRY: z.string().trim().default(""),
  ZK_CONFIG_NONCE: z.string().trim().default("7"),
  ZK_ARTIFACT_BASE_URL: z.string().trim().default(""),
  KYT_API_BASE: z.string().trim().default(""),
  KYT_INSPECT_TOKEN: z.string().trim().default(""),
  SERVICE_ACCOUNT_SECRET: z.string().trim().default(""),
});

export const ENVIRONMENT = Symbol("ENVIRONMENT");

export type Environment = z.infer<typeof environmentSchema>;

export function readEnvironment(
  source: NodeJS.ProcessEnv = process.env,
): Environment {
  return environmentSchema.parse(source);
}
