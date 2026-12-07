import { randomBytes } from "node:crypto";
import type { DataSource } from "typeorm";

export async function readNoteSalt(dataSource: DataSource): Promise<string> {
  const rows = await dataSource.query<{ value: string }[]>(
    "SELECT value FROM service_settings WHERE key = 'note_salt'",
  );
  const salt = rows[0]?.value;
  if (salt === undefined || salt.length === 0) {
    throw new Error("The note-derivation salt is missing; run the migrations");
  }
  return salt;
}

export async function rotateNoteSalt(dataSource: DataSource): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  await dataSource.query(
    "UPDATE service_settings SET value = $1 WHERE key = 'note_salt'",
    [salt],
  );
  return salt;
}
