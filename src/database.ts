import { DataSource } from "typeorm";
import type { Environment } from "./config/environment.js";
import { Plans1730000000000 } from "./migrations/1730000000000-plans.js";
import { ServiceSettings1730000000001 } from "./migrations/1730000000001-service-settings.js";

export async function connectDatabase(
  environment: Environment,
): Promise<DataSource> {
  const cert = environment.DATABASE_CERT;
  const dataSource = new DataSource({
    type: "postgres",
    url:
      cert.length === 0
        ? environment.DATABASE_URL
        : withoutSslQuery(environment.DATABASE_URL),
    ...(cert.length === 0 ? {} : { ssl: { ca: cert } }),
    migrations: [Plans1730000000000, ServiceSettings1730000000001],
  });
  await dataSource.initialize();
  await dataSource.runMigrations();
  return dataSource;
}

function withoutSslQuery(url: string): string {
  const parsed = new URL(url);
  parsed.searchParams.delete("sslmode");
  parsed.searchParams.delete("ssl");
  parsed.searchParams.delete("sslrootcert");
  return parsed.toString();
}
