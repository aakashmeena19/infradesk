import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { config } from "./config.js";

const execFileAsync = promisify(execFile);
const databaseNamePattern = /^[a-z][a-z0-9_]{2,47}$/;

export type ProvisionedPostgresDatabase = { name: string; username: string; password: string; host: string; port: number };

function managedNames(rawNames: string[]) {
  return [...new Set(rawNames.map((value) => value.trim().toLowerCase()).filter((value) => databaseNamePattern.test(value)))];
}

function postgresAdmin() {
  if (!config.postgresql.adminUser || !config.postgresql.adminPassword) throw new Error("PostgreSQL server configuration is incomplete. Add POSTGRESQL_ADMIN_USER and POSTGRESQL_ADMIN_PASSWORD to server-agent/.env.");
  if (!Number.isInteger(config.postgresql.port) || config.postgresql.port < 1 || config.postgresql.port > 65535) throw new Error("POSTGRESQL_PORT must be a valid port number.");
  return { user: config.postgresql.adminUser, password: config.postgresql.adminPassword };
}

async function runPsql(admin: { user: string; password: string }, database: string, sql: string) {
  await execFileAsync(config.postgresql.clientPath, ["--no-password", "--set", "ON_ERROR_STOP=1", "--host", config.postgresql.host, "--port", String(config.postgresql.port), "--username", admin.user, "--dbname", database, "--command", sql], {
    env: { ...process.env, PGPASSWORD: admin.password },
    timeout: 15_000,
    windowsHide: true,
    maxBuffer: 1024 * 1024,
  });
}

export async function provisionPostgresDatabase(rawName: string, rawUsername: string, password: string): Promise<ProvisionedPostgresDatabase> {
  const admin = postgresAdmin();
  const name = rawName.trim().toLowerCase();
  if (!databaseNamePattern.test(name)) throw new Error("Database name must start with a letter and contain only lowercase letters, numbers and underscores (3–48 characters).");
  const username = rawUsername.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]{2,31}$/.test(username)) throw new Error("Username must start with a letter and contain only lowercase letters, numbers and underscores (3–32 characters).");
  if (password.length < 8 || password.length > 128) throw new Error("Password must be 8–128 characters.");
  const quotedName = `\"${name.replaceAll("\"", "\"\"")}\"`;
  const quotedUser = `\"${username.replaceAll("\"", "\"\"")}\"`;
  const quotedPassword = `'${password.replaceAll("'", "''")}'`;

  try {
    await runPsql(admin, "postgres", `CREATE ROLE ${quotedUser} LOGIN PASSWORD ${quotedPassword}`);
    await runPsql(admin, "postgres", `CREATE DATABASE ${quotedName} OWNER ${quotedUser}`);
    await runPsql(admin, name, `GRANT ALL PRIVILEGES ON SCHEMA public TO ${quotedUser}; ALTER SCHEMA public OWNER TO ${quotedUser}`);
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/PGPASSWORD=[^\s]+/g, "PGPASSWORD=[redacted]") : "unknown error";
    throw new Error(`PostgreSQL could not create the database: ${detail}`);
  }

  return { name, username, password, host: config.postgresql.publicHost, port: config.postgresql.port };
}

/** Returns only requested InfraDesk-managed databases that still exist on PostgreSQL. */
export async function listPostgresDatabases(rawNames: string[]): Promise<string[]> {
  const names = managedNames(rawNames);
  if (names.length === 0) return [];
  const admin = postgresAdmin();
  const values = names.map((name) => `'${name}'`).join(", ");
  try {
    const { stdout } = await execFileAsync(config.postgresql.clientPath, ["--no-password", "--host", config.postgresql.host, "--port", String(config.postgresql.port), "--username", admin.user, "--dbname", "postgres", "--tuples-only", "--no-align", "--command", `SELECT datname FROM pg_database WHERE datname IN (${values})`], {
      env: { ...process.env, PGPASSWORD: admin.password }, timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024,
    });
    return managedNames(stdout.split(/\r?\n/));
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/PGPASSWORD=[^\s]+/g, "PGPASSWORD=[redacted]") : "unknown error";
    throw new Error(`PostgreSQL could not check managed databases: ${detail}`);
  }
}

/** Lists user databases only; PostgreSQL maintenance databases are excluded. */
export async function listAllPostgresDatabases(): Promise<string[]> {
  const admin = postgresAdmin();
  try {
    const { stdout } = await execFileAsync(config.postgresql.clientPath, ["--no-password", "--host", config.postgresql.host, "--port", String(config.postgresql.port), "--username", admin.user, "--dbname", "postgres", "--tuples-only", "--no-align", "--command", "SELECT datname FROM pg_database WHERE datistemplate = false AND datname <> 'postgres' ORDER BY datname"], {
      env: { ...process.env, PGPASSWORD: admin.password }, timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024,
    });
    return stdout.split(/\r?\n/).map((name) => name.trim()).filter((name) => name.length > 0 && name.length <= 63);
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/PGPASSWORD=[^\s]+/g, "PGPASSWORD=[redacted]") : "unknown error";
    throw new Error(`PostgreSQL could not list server databases: ${detail}`);
  }
}

/** Deletes an InfraDesk-created PostgreSQL database and its dedicated login role. */
export async function deletePostgresDatabase(rawName: string, rawUsername: string): Promise<void> {
  const admin = postgresAdmin();
  const name = rawName.trim().toLowerCase();
  const username = rawUsername.trim().toLowerCase();
  if (!databaseNamePattern.test(name) || !/^[a-z][a-z0-9_]{2,31}$/.test(username)) throw new Error("Invalid managed PostgreSQL database details.");
  const quotedName = `\"${name.replaceAll("\"", "\"\"")}\"`;
  const quotedUser = `\"${username.replaceAll("\"", "\"\"")}\"`;
  try {
    await runPsql(admin, "postgres", `DROP DATABASE IF EXISTS ${quotedName}`);
    await runPsql(admin, "postgres", `DROP ROLE IF EXISTS ${quotedUser}`);
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/PGPASSWORD=[^\s]+/g, "PGPASSWORD=[redacted]") : "unknown error";
    throw new Error(`PostgreSQL could not delete the database: ${detail}`);
  }
}
