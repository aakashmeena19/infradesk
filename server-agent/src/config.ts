import fs from "node:fs";
import path from "node:path";

function loadLocalEnv() {
  const file = path.join(process.cwd(), ".env");
  if (!fs.existsSync(file)) return;

  for (const rawLine of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = rawLine.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]]) continue;
    process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
}

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required.`);
  return value.replace(/\/$/, "");
}

function optional(name: string) {
  const value = process.env[name]?.trim();
  return value ? value.replace(/^['"]|['"]$/g, "") : null;
}

function optionalAllowBlank(name: string) {
  if (!Object.prototype.hasOwnProperty.call(process.env, name)) return null;
  return (process.env[name] ?? "").trim().replace(/^['"]|['"]$/g, "");
}

function mysqlPort() {
  const value = Number(optional("MYSQL_PORT") ?? "3306");
  if (!Number.isInteger(value) || value < 1 || value > 65535) throw new Error("MYSQL_PORT must be a valid port number.");
  return value;
}

function workingDirectory() {
  const value = process.env.COMMAND_WORKING_DIR?.trim();
  const directory = value ? path.resolve(value) : process.cwd();
  if (!fs.existsSync(directory) || !fs.statSync(directory).isDirectory()) {
    throw new Error(`COMMAND_WORKING_DIR does not exist or is not a directory: ${directory}`);
  }
  return directory;
}

loadLocalEnv();

export const config = {
  panelUrl: required("PANEL_URL"),
  agentSecret: required("AGENT_SECRET"),
  commandWorkingDirectory: workingDirectory(),
  projectsRootDirectory: optional("PROJECTS_ROOT_DIR") ?? path.join(workingDirectory(), "projects"),
  nginx: {
    executable: optional("NGINX_EXECUTABLE") ?? "nginx",
    configDirectory: optional("NGINX_CONFIG_DIRECTORY"),
  },
  certbot: {
    executable: optional("CERTBOT_EXECUTABLE") ?? "certbot",
    email: optional("CERTBOT_EMAIL"),
  },
  mysql: {
    clientPath: optional("MYSQL_CLIENT_PATH") ?? "mysql",
    host: optional("MYSQL_HOST") ?? "127.0.0.1",
    port: mysqlPort(),
    adminUser: optional("MYSQL_ADMIN_USER"),
    // XAMPP/MariaDB commonly uses a deliberately blank local root password.
    // Keep an explicit empty value distinct from an absent environment variable.
    adminPassword: optionalAllowBlank("MYSQL_ADMIN_PASSWORD"),
    publicHost: optional("MYSQL_PUBLIC_HOST") ?? optional("MYSQL_HOST") ?? "127.0.0.1",
  },
  postgresql: {
    clientPath: optional("POSTGRESQL_CLIENT_PATH") ?? "psql",
    host: optional("POSTGRESQL_HOST") ?? "127.0.0.1",
    port: Number(optional("POSTGRESQL_PORT") ?? "5432"),
    adminUser: optional("POSTGRESQL_ADMIN_USER"),
    adminPassword: optional("POSTGRESQL_ADMIN_PASSWORD"),
    publicHost: optional("POSTGRESQL_PUBLIC_HOST") ?? optional("POSTGRESQL_HOST") ?? "127.0.0.1",
  },
};
