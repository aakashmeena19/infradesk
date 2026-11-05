import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { config } from "./config.js";

const execFileAsync = promisify(execFile);
const databaseNamePattern = /^[a-z][a-z0-9_]{2,47}$/;

export type ProvisionedDatabase = {
  name: string;
  username: string;
  password: string;
  host: string;
  port: number;
};

function managedNames(rawNames: string[]) {
  return [...new Set(rawNames.map((value) => value.trim().toLowerCase()).filter((value) => databaseNamePattern.test(value)))];
}

function mysqlAdmin() {
  if (!config.mysql.adminUser || config.mysql.adminPassword === null) throw new Error("MySQL server configuration is incomplete. Add MYSQL_ADMIN_USER and MYSQL_ADMIN_PASSWORD to server-agent/.env.");
  return { user: config.mysql.adminUser, password: config.mysql.adminPassword };
}

export async function provisionDatabase(rawName: string, rawUsername: string, password: string): Promise<ProvisionedDatabase> {
  const admin = mysqlAdmin();
  const name = rawName.trim().toLowerCase();
  if (!databaseNamePattern.test(name)) {
    throw new Error("Database name must start with a letter and contain only lowercase letters, numbers and underscores (3–48 characters).");
  }
  const username = rawUsername.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]{2,31}$/.test(username)) throw new Error("Username must start with a letter and contain only lowercase letters, numbers and underscores (3–32 characters).");
  if (password.length < 8 || password.length > 128) throw new Error("Password must be 8–128 characters.");
  const quotedName = `\`${name.replaceAll("`", "``")}\``;
  const quotedUser = `'${username.replaceAll("'", "''")}'@'%'`;
  const quotedPassword = `'${password.replaceAll("'", "''")}'`;
  const sql = [
    `CREATE DATABASE ${quotedName} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    `CREATE USER ${quotedUser} IDENTIFIED BY ${quotedPassword}`,
    `GRANT ALL PRIVILEGES ON ${quotedName}.* TO ${quotedUser}`,
    "FLUSH PRIVILEGES",
  ].join("; ");

  try {
    await execFileAsync(config.mysql.clientPath, ["--protocol=TCP", `--host=${config.mysql.host}`, `--port=${config.mysql.port}`, `--user=${admin.user}`, "--batch", "--skip-column-names", "--execute", sql], {
      env: { ...process.env, MYSQL_PWD: admin.password },
      timeout: 15_000,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/MYSQL_PWD=[^\s]+/g, "MYSQL_PWD=[redacted]") : "unknown error";
    throw new Error(`MySQL could not create the database: ${detail}`);
  }

  return { name, username, password, host: config.mysql.publicHost, port: config.mysql.port };
}

/** Returns only requested InfraDesk-managed databases that still exist on MySQL. */
export async function listMySqlDatabases(rawNames: string[]): Promise<string[]> {
  const names = managedNames(rawNames);
  if (names.length === 0) return [];
  const admin = mysqlAdmin();
  const values = names.map((name) => `'${name}'`).join(", ");
  const sql = `SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME IN (${values})`;
  try {
    const { stdout } = await execFileAsync(config.mysql.clientPath, ["--protocol=TCP", `--host=${config.mysql.host}`, `--port=${config.mysql.port}`, `--user=${admin.user}`, "--batch", "--skip-column-names", "--execute", sql], {
      env: { ...process.env, MYSQL_PWD: admin.password }, timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024,
    });
    return managedNames(stdout.split(/\r?\n/));
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/MYSQL_PWD=[^\s]+/g, "MYSQL_PWD=[redacted]") : "unknown error";
    throw new Error(`MySQL could not check managed databases: ${detail}`);
  }
}

/** Lists user databases only; MySQL system schemas are intentionally excluded. */
export async function listAllMySqlDatabases(): Promise<string[]> {
  const admin = mysqlAdmin();
  const sql = "SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME NOT IN ('information_schema', 'mysql', 'performance_schema', 'sys', 'phpmyadmin') ORDER BY SCHEMA_NAME";
  try {
    const { stdout } = await execFileAsync(config.mysql.clientPath, ["--protocol=TCP", `--host=${config.mysql.host}`, `--port=${config.mysql.port}`, `--user=${admin.user}`, "--batch", "--skip-column-names", "--execute", sql], {
      env: { ...process.env, MYSQL_PWD: admin.password }, timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024,
    });
    return stdout.split(/\r?\n/).map((name) => name.trim()).filter((name) => name.length > 0 && name.length <= 64);
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/MYSQL_PWD=[^\s]+/g, "MYSQL_PWD=[redacted]") : "unknown error";
    throw new Error(`MySQL could not list server databases: ${detail}`);
  }
}

/** Deletes a database and its dedicated InfraDesk-created MySQL user. */
export async function deleteMySqlDatabase(rawName: string, rawUsername: string): Promise<void> {
  const admin = mysqlAdmin();
  const name = rawName.trim().toLowerCase();
  const username = rawUsername.trim().toLowerCase();
  if (!databaseNamePattern.test(name) || !/^[a-z][a-z0-9_]{2,31}$/.test(username)) throw new Error("Invalid managed MySQL database details.");
  const sql = `DROP DATABASE IF EXISTS \`${name}\`; DROP USER IF EXISTS '${username}'@'%'; FLUSH PRIVILEGES`;
  try {
    await execFileAsync(config.mysql.clientPath, ["--protocol=TCP", `--host=${config.mysql.host}`, `--port=${config.mysql.port}`, `--user=${admin.user}`, "--batch", "--skip-column-names", "--execute", sql], {
      env: { ...process.env, MYSQL_PWD: admin.password }, timeout: 15_000, windowsHide: true, maxBuffer: 1024 * 1024,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message.replace(/MYSQL_PWD=[^\s]+/g, "MYSQL_PWD=[redacted]") : "unknown error";
    throw new Error(`MySQL could not delete the database: ${detail}`);
  }
}
