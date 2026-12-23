import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { PrismaClient } from "@prisma/client";
import { jwtVerify } from "jose";
import next from "next";
import { Server } from "socket.io";

try { process.loadEnvFile(".env"); } catch {}

const dev = !process.argv.includes("--production");
const hostname = process.env.HOST;
const port = Number(process.env.PORT ?? 3000);
const app = next({ dev, hostname: hostname ?? "localhost", port });
const prisma = new PrismaClient();
const MAX_BUFFER_SIZE = 250_000;
let terminalOutput = "";
let activeAgent = null;
let latestMetrics = null;
let lastMetricCleanup = 0;
const pendingDatabaseRequests = new Map();
const pendingDatabaseSyncs = new Map();
const pendingDatabaseInventories = new Map();
const pendingDatabaseDeletions = new Map();
const pendingDeployments = new Map();
const pendingDomainDeployments = new Map();
const pendingProjectControls = new Map();
const pendingSslRequests = new Map();
const pendingRepositoryRequests = new Map();
const pendingRepositoryFileRequests = new Map();
const pendingAppTerminals = new Map();

function cookieValue(header, name) {
  return header?.split(";").map((value) => value.trim()).find((value) => value.startsWith(`${name}=`))?.slice(name.length + 1);
}

function jwtSecret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET must be configured.");
  return new TextEncoder().encode(value);
}

function validAgentSecret(value) {
  const expected = process.env.AGENT_SECRET;
  return Boolean(expected && typeof value === "string" && expected.length === value.length && timingSafeEqual(Buffer.from(expected), Buffer.from(value)));
}

function projectEncryptionKey() {
  const value = process.env.ENV_ENCRYPTION_KEY;
  const key = value ? Buffer.from(value, "base64") : null;
  if (!key || key.length !== 32) throw new Error("ENV_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  return key;
}

function decryptProjectEnvironment(value) {
  const payload = Buffer.from(value, "base64");
  if (payload.length < 29) throw new Error("Stored project environment value is invalid.");
  const decipher = createDecipheriv("aes-256-gcm", projectEncryptionKey(), payload.subarray(0, 12));
  decipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([decipher.update(payload.subarray(28)), decipher.final()]).toString("utf8");
}

function encryptProjectSecret(value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", projectEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

function parseGitHubRepository(repositoryUrl) {
  let url;
  try { url = new URL(repositoryUrl); } catch { return null; }
  if (!['https:', 'http:'].includes(url.protocol) || url.hostname.toLowerCase() !== 'github.com') return null;
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length !== 2) return null;
  const [owner, rawRepository] = segments;
  const repositorySlug = rawRepository.replace(/\.git$/i, '').toLowerCase();
  const githubOwner = owner.toLowerCase();
  if (!/^[a-z0-9-]+$/.test(githubOwner) || !/^[a-z0-9._-]+$/.test(repositorySlug)) return null;
  return { githubOwner, repositorySlug, localPath: `${githubOwner}/${repositorySlug}` };
}

function agentStatus() {
  return { connected: Boolean(activeAgent?.connected), workingDirectory: activeAgent?.data.workingDirectory ?? null };
}

function monitoringStatus() {
  return { connected: Boolean(activeAgent?.connected), metrics: latestMetrics };
}

async function socketCan(socket, permission, event, fallback = "You don't have permission to perform this action.") {
  if (!socket.data.userId) return false;
  let user;
  if (socket.data.agentTokenId) {
    const workspace = await prisma.agentToken.findFirst({
      where: { id: socket.data.agentTokenId, revokedAt: null, expiresAt: { gt: new Date() }, user: { id: socket.data.userId, isActive: true } },
      include: {
        user: {
          include: {
            role: {
              include: {
                permissions: {
                  include: { permission: { select: { key: true } } },
                },
              },
            },
          },
        },
      },
    });
    user = workspace?.user;
  } else {
    user = await prisma.user.findFirst({ where: { id: socket.data.userId, isActive: true }, include: { role: { include: { permissions: { include: { permission: { select: { key: true } } } } } } } });
  }
  if (!user) {
    socket.emit(event, { ok: false, error: "Agent workspace is expired, revoked, or its administrator is inactive.", code: "UNAUTHORIZED" });
    if (socket.data.agentTokenId) socket.disconnect(true);
    return false;
  }
  if (user?.role.key === "SUPER_ADMIN" || user?.role.permissions.some((link) => link.permission.key === permission)) return true;
  socket.emit(event, { ok: false, error: fallback, code: "FORBIDDEN", requiredPermission: permission });
  return false;
}

function closeBrowserAppTerminals(socketId, reason = "Application terminal closed.") {
  for (const [sessionId, terminal] of pendingAppTerminals) {
    if (terminal.socketId !== socketId) continue;
    pendingAppTerminals.delete(sessionId);
    activeAgent?.emit("app-terminal:close", sessionId);
    io.to(socketId).emit("app-terminal:closed", { sessionId, reason });
  }
}

function closeProjectAppTerminals(projectIds, reason = "Application terminal closed because its repository is being deleted.") {
  const projectIdSet = new Set(projectIds);
  for (const [sessionId, terminal] of pendingAppTerminals) {
    if (!projectIdSet.has(terminal.projectId)) continue;
    pendingAppTerminals.delete(sessionId);
    activeAgent?.emit("app-terminal:close", sessionId);
    io.to(terminal.socketId).emit("app-terminal:closed", { sessionId, reason });
  }
}

function normalizeMetrics(value) {
  if (!value || typeof value !== "object") return null;
  const numeric = ["cpuCores", "cpuPercent", "ramTotalBytes", "ramUsedBytes", "uptimeSeconds"];
  if (numeric.some((key) => !Number.isFinite(value[key]))) return null;
  const text = ["hostname", "platform", "release", "architecture", "workingDirectory"];
  if (text.some((key) => typeof value[key] !== "string" || value[key].length > 500)) return null;
  const diskValue = (key) => value[key] === null || value[key] === undefined ? null : Number.isFinite(value[key]) && value[key] >= 0 ? Math.round(value[key]) : null;
  const ramTotalBytes = Math.round(value.ramTotalBytes);
  const ramUsedBytes = Math.round(value.ramUsedBytes);
  if (ramTotalBytes <= 0 || ramUsedBytes < 0 || ramUsedBytes > ramTotalBytes) return null;
  return {
    hostname: value.hostname,
    platform: value.platform,
    release: value.release,
    architecture: value.architecture,
    workingDirectory: value.workingDirectory,
    cpuCores: Math.max(1, Math.min(4096, Math.round(value.cpuCores))),
    cpuPercent: Math.max(0, Math.min(100, Number(value.cpuPercent.toFixed(1)))),
    ramTotalBytes,
    ramUsedBytes,
    diskTotalBytes: diskValue("diskTotalBytes"),
    diskUsedBytes: diskValue("diskUsedBytes"),
    diskFreeBytes: diskValue("diskFreeBytes"),
    uptimeSeconds: Math.max(0, Math.min(2147483647, Math.round(value.uptimeSeconds))),
    createdAt: new Date().toISOString(),
  };
}

async function saveMetrics(metrics) {
  const lastSeenAt = new Date(metrics.createdAt);
  await prisma.$transaction([
    prisma.serverHeartbeat.upsert({
      where: { id: "primary" },
      create: { id: "primary", hostname: metrics.hostname, platform: metrics.platform, release: metrics.release, architecture: metrics.architecture, workingDirectory: metrics.workingDirectory, cpuCores: metrics.cpuCores, uptimeSeconds: metrics.uptimeSeconds, isOnline: true, lastSeenAt },
      update: { hostname: metrics.hostname, platform: metrics.platform, release: metrics.release, architecture: metrics.architecture, workingDirectory: metrics.workingDirectory, cpuCores: metrics.cpuCores, uptimeSeconds: metrics.uptimeSeconds, isOnline: true, lastSeenAt },
    }),
    prisma.serverMetric.create({ data: { cpuPercent: metrics.cpuPercent, ramTotalBytes: BigInt(metrics.ramTotalBytes), ramUsedBytes: BigInt(metrics.ramUsedBytes), diskTotalBytes: metrics.diskTotalBytes === null ? null : BigInt(metrics.diskTotalBytes), diskUsedBytes: metrics.diskUsedBytes === null ? null : BigInt(metrics.diskUsedBytes), diskFreeBytes: metrics.diskFreeBytes === null ? null : BigInt(metrics.diskFreeBytes), uptimeSeconds: metrics.uptimeSeconds } }),
  ]);
  if (Date.now() - lastMetricCleanup > 6 * 60 * 60 * 1000) {
    lastMetricCleanup = Date.now();
    await prisma.serverMetric.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } });
  }
}

await app.prepare();
const server = createServer(app.getRequestHandler());
const io = new Server(server, { path: "/socket.io", transports: ["websocket"] });

io.use(async (socket, nextMiddleware) => {
  try {
    if (socket.handshake.auth?.role === "agent") {
      if (!validAgentSecret(socket.handshake.auth.secret)) throw new Error("Invalid agent secret.");
      socket.data.kind = "agent";
      socket.data.workingDirectory = typeof socket.handshake.auth.workingDirectory === "string" ? socket.handshake.auth.workingDirectory.slice(0, 500) : null;
      return nextMiddleware();
    }

    const agentToken = socket.handshake.auth?.agentToken;
    if (typeof agentToken === "string" && agentToken.startsWith("idk_") && agentToken.length >= 40) {
      const workspace = await prisma.agentToken.findFirst({
        where: { tokenHash: createHash("sha256").update(agentToken).digest("hex"), revokedAt: null, expiresAt: { gt: new Date() }, user: { isActive: true } },
        include: { user: { select: { id: true, name: true } } },
      });
      if (!workspace) throw new Error("Invalid agent workspace.");
      socket.data.kind = "workspace";
      socket.data.userId = workspace.user.id;
      socket.data.userName = `${workspace.user.name} via agent workspace`;
      socket.data.agentTokenId = workspace.id;
      void prisma.agentToken.update({ where: { id: workspace.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
      return nextMiddleware();
    }

    const token = cookieValue(socket.handshake.headers.cookie, "infradesk_session");
    if (!token) throw new Error("Missing session.");
    const { payload } = await jwtVerify(token, jwtSecret());
    if (!payload.sub) throw new Error("Invalid session.");
    const user = await prisma.user.findFirst({ where: { id: payload.sub, isActive: true }, select: { id: true, name: true } });
    if (!user) throw new Error("Inactive account.");
    socket.data.kind = "browser";
    socket.data.userId = user.id;
    socket.data.userName = user.name;
    nextMiddleware();
  } catch {
    nextMiddleware(new Error("Unauthorized"));
  }
});

io.on("connection", (socket) => {
  if (socket.data.kind === "agent") {
    activeAgent = socket;
    io.to("terminal").emit("agent:status", agentStatus());
    socket.on("agent:terminal-ready", (status) => {
      if (typeof status?.workingDirectory === "string") socket.data.workingDirectory = status.workingDirectory.slice(0, 500);
      activeAgent = socket;
      io.to("terminal").emit("agent:status", agentStatus());
    });
    socket.on("agent:terminal-output", (content) => {
      if (typeof content !== "string" || content.length > 64_000) return;
      terminalOutput = `${terminalOutput}${content}`.slice(-MAX_BUFFER_SIZE);
      io.to("terminal").emit("terminal:output", content);
    });
    socket.on("agent:metrics", async (rawMetrics) => {
      const metrics = normalizeMetrics(rawMetrics);
      if (!metrics) return;
      latestMetrics = metrics;
      try {
        await saveMetrics(metrics);
        io.to("monitoring").emit("monitoring:metric", metrics);
        io.to("monitoring").emit("monitoring:status", monitoringStatus());
      } catch (error) {
        console.error("Unable to save monitoring metrics", error);
      }
    });
    socket.on("agent:database-result", async (result) => {
      if (!result || typeof result.requestId !== "string") return;
      const pending = pendingDatabaseRequests.get(result.requestId);
      if (!pending || pending.provider !== "MYSQL") return;
      pendingDatabaseRequests.delete(result.requestId);
      if (!result.ok || !result.database || typeof result.database !== "object") {
        io.to(pending.socketId).emit("database:result", { ok: false, error: typeof result.error === "string" ? result.error : "Database provisioning failed." });
        return;
      }
      const database = result.database;
      if (![database.name, database.username, database.host].every((value) => typeof value === "string") || !Number.isInteger(database.port) || typeof database.password !== "string") {
        io.to(pending.socketId).emit("database:result", { ok: false, error: "Server agent returned an invalid database response." });
        return;
      }
      try {
        const saved = await prisma.managedDatabase.create({ data: { name: database.name, dbUser: database.username, provider: "MYSQL", host: database.host, port: database.port, createdById: pending.userId } });
        await prisma.auditLog.create({ data: { actorId: pending.userId, actorName: pending.userName, action: "DATABASE_CREATED", description: `Created MySQL database: ${saved.name}` } });
        io.to(pending.socketId).emit("database:result", { ok: true, database: { id: saved.id, name: saved.name, username: saved.dbUser, host: saved.host, port: saved.port, password: database.password, createdAt: saved.createdAt.toISOString() } });
      } catch (error) {
        console.error("Unable to save managed database", error);
        io.to(pending.socketId).emit("database:result", { ok: false, error: "MySQL database was created, but InfraDesk could not save its record. Check the MySQL server before retrying." });
      }
    });
    socket.on("agent:postgresql-result", async (result) => {
      if (!result || typeof result.requestId !== "string") return;
      const pending = pendingDatabaseRequests.get(result.requestId);
      if (!pending || pending.provider !== "POSTGRESQL") return;
      pendingDatabaseRequests.delete(result.requestId);
      if (!result.ok || !result.database || typeof result.database !== "object") {
        io.to(pending.socketId).emit("postgresql:result", { ok: false, error: typeof result.error === "string" ? result.error : "PostgreSQL provisioning failed." });
        return;
      }
      const database = result.database;
      if (![database.name, database.username, database.host].every((value) => typeof value === "string") || !Number.isInteger(database.port) || typeof database.password !== "string") {
        io.to(pending.socketId).emit("postgresql:result", { ok: false, error: "Server agent returned an invalid PostgreSQL response." });
        return;
      }
      try {
        const saved = await prisma.managedDatabase.create({ data: { name: database.name, dbUser: database.username, provider: "POSTGRESQL", host: database.host, port: database.port, createdById: pending.userId } });
        await prisma.auditLog.create({ data: { actorId: pending.userId, actorName: pending.userName, action: "DATABASE_CREATED", description: `Created PostgreSQL database: ${saved.name}` } });
        io.to(pending.socketId).emit("postgresql:result", { ok: true, database: { id: saved.id, name: saved.name, username: saved.dbUser, host: saved.host, port: saved.port, password: database.password, createdAt: saved.createdAt.toISOString() } });
      } catch (error) {
        console.error("Unable to save managed PostgreSQL database", error);
        io.to(pending.socketId).emit("postgresql:result", { ok: false, error: "PostgreSQL database was created, but InfraDesk could not save its record. Check PostgreSQL before retrying." });
      }
    });
    socket.on("agent:database-sync-result", async (result) => {
      if (!result || typeof result.requestId !== "string") return;
      const pending = pendingDatabaseSyncs.get(result.requestId);
      if (!pending || result.provider !== pending.provider) return;
      pendingDatabaseSyncs.delete(result.requestId);
      if (!result.ok || !Array.isArray(result.names) || result.names.some((name) => typeof name !== "string")) {
        io.to(pending.socketId).emit("database:sync-result", { ok: false, error: typeof result.error === "string" ? result.error : "Server database check failed." });
        return;
      }
      const existingNames = new Set(result.names.map((name) => name.trim().toLowerCase()));
      const staleIds = pending.databases.filter((database) => !existingNames.has(database.name)).map((database) => database.id);
      try {
        if (staleIds.length) await prisma.managedDatabase.deleteMany({ where: { id: { in: staleIds } } });
        io.to(pending.socketId).emit("database:sync-result", { ok: true, removed: staleIds.length });
      } catch (error) {
        console.error("Unable to remove stale managed database records", error);
        io.to(pending.socketId).emit("database:sync-result", { ok: false, error: "The server check succeeded, but InfraDesk could not update its records." });
      }
    });
    socket.on("agent:database-inventory-result", (result) => {
      if (!result || typeof result.requestId !== "string") return;
      const pending = pendingDatabaseInventories.get(result.requestId);
      if (!pending || result.provider !== pending.provider) return;
      pendingDatabaseInventories.delete(result.requestId);
      if (!result.ok || !Array.isArray(result.names) || result.names.some((name) => typeof name !== "string" || name.length > 64)) {
        io.to(pending.socketId).emit("database:inventory-result", { ok: false, error: typeof result.error === "string" ? result.error : "Server database inventory failed." });
        return;
      }
      io.to(pending.socketId).emit("database:inventory-result", { ok: true, names: result.names });
    });
    socket.on("agent:database-delete-result", async (result) => {
      if (!result || typeof result.requestId !== "string") return;
      const pending = pendingDatabaseDeletions.get(result.requestId);
      if (!pending || result.provider !== pending.provider) return;
      pendingDatabaseDeletions.delete(result.requestId);
      if (!result.ok) {
        io.to(pending.socketId).emit("database:delete-result", { ok: false, error: typeof result.error === "string" ? result.error : "Database deletion failed." });
        return;
      }
      try {
        await prisma.$transaction([
          prisma.managedDatabase.delete({ where: { id: pending.databaseId } }),
          prisma.auditLog.create({ data: { actorId: pending.userId, actorName: pending.userName, action: "SETTINGS_UPDATED", description: `Deleted ${pending.provider === "MYSQL" ? "MySQL" : "PostgreSQL"} database: ${pending.databaseName}` } }),
        ]);
        io.to(pending.socketId).emit("database:delete-result", { ok: true, name: pending.databaseName });
      } catch (error) {
        console.error("Database was deleted but its InfraDesk record could not be removed", error);
        io.to(pending.socketId).emit("database:delete-result", { ok: false, error: "Database was deleted on the server, but InfraDesk could not remove its record. Use Sync server." });
      }
    });
    socket.on("agent:repository-output", (event) => { const pending = pendingRepositoryRequests.get(event?.requestId); if (pending && typeof event?.text === "string") io.to(pending.socketId).emit("repository:output", event); });
    socket.on("agent:repository-started", (event) => { const pending = pendingRepositoryRequests.get(event?.requestId); if (pending) io.to(pending.socketId).emit("repository:agent-started"); });
    socket.on("agent:repository-result", async (event) => {
      const pending = pendingRepositoryRequests.get(event?.requestId); if (!pending) return;
      pendingRepositoryRequests.delete(event.requestId);
      if (pending.importRepository) {
        if (!event.ok) return io.to(pending.socketId).emit("repository:result", { ok: false, output: typeof event.output === "string" ? event.output : "", error: event.error ?? "Repository clone failed." });
        try {
          await prisma.repository.create({ data: pending.importRepository });
        } catch (error) {
          console.error("Unable to save successfully cloned repository", error);
          return io.to(pending.socketId).emit("repository:result", { ok: false, output: typeof event.output === "string" ? event.output : "", error: "Repository cloned, but InfraDesk could not save it. Delete the server folder before retrying." });
        }
      } else if (!event.ok && pending.importRepositoryId) {
        try { await prisma.repository.delete({ where: { id: pending.importRepositoryId } }); }
        catch (error) { console.error("Unable to remove failed repository import", error); }
      }
      io.to(pending.socketId).emit("repository:result", { ok: Boolean(event.ok), repositoryId: pending.importRepository?.id ?? pending.importRepositoryId, githubOwner: pending.importRepository?.githubOwner, repositorySlug: pending.importRepository?.repositorySlug, files: Array.isArray(event.files) ? event.files : [], applications: Array.isArray(event.applications) ? event.applications : [], output: typeof event.output === "string" ? event.output : "", error: event.error });
    });
    socket.on("agent:repository-tree-result", (event) => {
      const pending = pendingRepositoryRequests.get(event?.requestId); if (!pending) return;
      pendingRepositoryRequests.delete(event.requestId);
      io.to(pending.socketId).emit("repository:tree-result", { ok: Boolean(event.ok), files: Array.isArray(event.files) ? event.files : [], applications: Array.isArray(event.applications) ? event.applications : [], error: event.error });
    });
    socket.on("agent:repository-file-result", (event) => {
      const pending = pendingRepositoryFileRequests.get(event?.requestId);
      if (!pending || pending.operation !== "read") return;
      pendingRepositoryFileRequests.delete(event.requestId);
      io.to(pending.socketId).emit("repository:file-result", { requestId: event.requestId, ok: Boolean(event.ok), filePath: pending.filePath, content: typeof event.content === "string" ? event.content : "", error: event.error });
    });
    socket.on("agent:repository-file-save-result", async (event) => {
      const pending = pendingRepositoryFileRequests.get(event?.requestId);
      if (!pending || pending.operation !== "save") return;
      pendingRepositoryFileRequests.delete(event.requestId);
      if (!event.ok) return io.to(pending.socketId).emit("repository:file-save-result", { requestId: event.requestId, ok: false, filePath: pending.filePath, error: event.error ?? "Unable to save repository file." });
      try {
        await prisma.auditLog.create({ data: { actorId: pending.userId, actorName: pending.userName, action: "SETTINGS_UPDATED", description: `Edited repository file: ${pending.repositoryName}/${pending.filePath}` } });
      } catch (error) { console.error("Unable to write repository file audit log", error); }
      io.to(pending.socketId).emit("repository:file-save-result", { requestId: event.requestId, ok: true, filePath: pending.filePath });
    });
    socket.on("agent:repository-delete-result", async (event) => {
      const pending = pendingRepositoryRequests.get(event?.requestId); if (!pending) return;
      pendingRepositoryRequests.delete(event.requestId);
      if (!event.ok) return io.to(pending.socketId).emit("repository:delete-result", { ok: false, error: event.error ?? "Repository deletion failed." });
      try { await prisma.repository.delete({ where: { id: pending.repositoryId } }); io.to(pending.socketId).emit("repository:delete-result", { ok: true }); }
      catch (error) { console.error("Unable to remove repository record", error); io.to(pending.socketId).emit("repository:delete-result", { ok: false, error: "Server folder was removed, but the panel record could not be deleted." }); }
    });
    socket.on("agent:app-terminal-ready", (event) => {
      const pending = pendingAppTerminals.get(event?.sessionId);
      if (!pending || typeof event?.workingDirectory !== "string") return;
      pending.ready = true;
      io.to(pending.socketId).emit("app-terminal:ready", { sessionId: event.sessionId, workingDirectory: event.workingDirectory });
    });
    socket.on("agent:app-terminal-output", (event) => {
      const pending = pendingAppTerminals.get(event?.sessionId);
      if (!pending || typeof event?.content !== "string") return;
      pending.output = `${pending.output}${event.content}`.slice(-MAX_BUFFER_SIZE);
      io.to(pending.socketId).emit("app-terminal:output", { sessionId: event.sessionId, content: event.content });
    });
    socket.on("agent:app-terminal-error", (event) => {
      const pending = pendingAppTerminals.get(event?.sessionId);
      if (!pending) return;
      pendingAppTerminals.delete(event.sessionId);
      io.to(pending.socketId).emit("app-terminal:error", { sessionId: event.sessionId, error: typeof event?.error === "string" ? event.error : "Unable to open application terminal." });
    });
    socket.on("agent:app-terminal-closed", (event) => {
      const pending = pendingAppTerminals.get(event?.sessionId);
      if (!pending) return;
      pendingAppTerminals.delete(event.sessionId);
      io.to(pending.socketId).emit("app-terminal:closed", { sessionId: event.sessionId, reason: "Application terminal closed." });
    });
    socket.on("agent:project-output", (event) => {
      const pending = pendingDeployments.get(event?.deploymentId);
      if (!pending || typeof event?.text !== "string") return;
      pending.output = `${pending.output}${event.text}`.slice(-250000);
      io.to(pending.socketId).emit("project:output", event);
    });
    socket.on("agent:project-result", async (event) => {
      const pending = pendingDeployments.get(event?.deploymentId);
      if (!pending) return;
      pendingDeployments.delete(event.deploymentId);
      const output = typeof event.output === "string" ? event.output.slice(-250000) : pending.output;
      const status = event.ok ? "SUCCESS" : "FAILED";
      await prisma.projectDeployment.update({ where: { id: event.deploymentId }, data: { status, output, finishedAt: new Date() } });
      if (event.ok) await prisma.project.update({ where: { id: pending.projectId }, data: { lastDeployedAt: new Date() } });
      io.to(pending.socketId).emit("project:result", { ok: Boolean(event.ok), error: event.error, output });
    });
    socket.on("agent:nginx-output", (event) => {
      const pending = pendingDomainDeployments.get(event?.requestId);
      if (!pending || typeof event?.text !== "string") return;
      pending.output = `${pending.output}${event.text}`.slice(-250000);
      io.to(pending.socketId).emit("domain:output", event);
    });
    socket.on("agent:nginx-result", async (event) => {
      const pending = pendingDomainDeployments.get(event?.requestId);
      if (!pending) return;
      pendingDomainDeployments.delete(event.requestId);
      const output = typeof event.output === "string" ? event.output.slice(-250000) : pending.output;
      const ok = Boolean(event.ok);
      await prisma.project.update({ where: { id: pending.projectId }, data: { domainStatus: ok ? "LIVE" : "FAILED", domainError: ok ? null : (typeof event.error === "string" ? event.error.slice(0, 1000) : "Nginx deployment failed."), domainDeployedAt: ok ? new Date() : null } });
      io.to(pending.socketId).emit("domain:result", { ok, error: event.error, output });
    });
    socket.on("agent:project-control-output", (event) => {
      const pending = pendingProjectControls.get(event?.requestId);
      if (!pending || typeof event?.text !== "string") return;
      pending.output = `${pending.output}${event.text}`.slice(-250000);
      io.to(pending.socketId).emit("project:control-output", event);
    });
    socket.on("agent:project-control-result", (event) => {
      const pending = pendingProjectControls.get(event?.requestId);
      if (!pending) return;
      pendingProjectControls.delete(event.requestId);
      io.to(pending.socketId).emit("project:control-result", { ok: Boolean(event.ok), action: pending.action, error: event.error, output: typeof event.output === "string" ? event.output.slice(-250000) : pending.output });
    });
    socket.on("agent:ssl-output", (event) => {
      const pending = pendingSslRequests.get(event?.requestId);
      if (!pending || typeof event?.text !== "string") return;
      pending.output = `${pending.output}${event.text}`.slice(-250000);
      io.to(pending.socketId).emit("ssl:output", event);
    });
    socket.on("agent:ssl-result", async (event) => {
      const pending = pendingSslRequests.get(event?.requestId);
      if (!pending) return;
      pendingSslRequests.delete(event.requestId);
      const ok = Boolean(event.ok);
      const output = typeof event.output === "string" ? event.output.slice(-250000) : pending.output;
      await prisma.project.update({ where: { id: pending.projectId }, data: { sslStatus: ok ? "ACTIVE" : "FAILED", sslError: ok ? null : (typeof event.error === "string" ? event.error.slice(0, 1000) : "SSL certificate issuance failed."), sslIssuedAt: ok ? new Date() : null } });
      io.to(pending.socketId).emit("ssl:result", { ok, error: event.error, output });
    });
    socket.on("disconnect", async () => {
      const disconnectedActiveAgent = activeAgent?.id === socket.id;
      if (disconnectedActiveAgent) activeAgent = null;
      io.to("terminal").emit("agent:status", agentStatus());
      io.to("monitoring").emit("monitoring:status", monitoringStatus());
      if (disconnectedActiveAgent) {
        for (const [sessionId, terminal] of pendingAppTerminals) {
          pendingAppTerminals.delete(sessionId);
          io.to(terminal.socketId).emit("app-terminal:error", { sessionId, error: "Server agent disconnected. Reopen the application terminal after it reconnects." });
        }
        try { await prisma.serverHeartbeat.updateMany({ where: { id: "primary" }, data: { isOnline: false } }); } catch (error) { console.error("Unable to mark agent offline", error); }
      }
    });
    return;
  }

  socket.join("terminal");
  socket.emit("agent:status", agentStatus());
  socket.emit("terminal:buffer", terminalOutput);
  socket.on("terminal:input", async (input) => {
    if (!await socketCan(socket, "terminal.execute", "terminal:error") || typeof input !== "string" || input.length === 0 || input.length > 8_000) return;
    activeAgent?.emit("terminal:input", input);
  });
  socket.on("terminal:interrupt", async () => {
    if (await socketCan(socket, "terminal.execute", "terminal:error")) activeAgent?.emit("terminal:interrupt");
  });
  socket.on("app-terminal:open", async (projectId) => {
    if (!await socketCan(socket, "projects.terminal", "app-terminal:error")) return;
    if (typeof projectId !== "string" || !activeAgent?.connected) return socket.emit("app-terminal:error", { error: "Application or server agent is unavailable." });
    try {
      const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, repositoryId: true, repositoryPath: true, repository: { select: { localPath: true } } } });
      if (!project) return socket.emit("app-terminal:error", { error: "Application was not found." });
      const sessionId = randomUUID();
      pendingAppTerminals.set(sessionId, { socketId: socket.id, projectId: project.id, output: "", ready: false });
      activeAgent.emit("app-terminal:open", { sessionId, repositoryId: project.repositoryId, repositoryLocalPath: project.repository.localPath, repositoryPath: project.repositoryPath });
      socket.emit("app-terminal:opening", { sessionId });
      setTimeout(() => {
        const pending = pendingAppTerminals.get(sessionId);
        if (!pending || pending.ready) return;
        pendingAppTerminals.delete(sessionId);
        activeAgent?.emit("app-terminal:close", sessionId);
        io.to(socket.id).emit("app-terminal:error", { sessionId, error: "Server agent did not open the application terminal in time." });
      }, 30_000).unref();
    } catch (error) {
      console.error("Unable to open application terminal", error);
      socket.emit("app-terminal:error", { error: "Unable to open the application terminal." });
    }
  });
  socket.on("app-terminal:input", async (request) => {
    const sessionId = request?.sessionId;
    const input = request?.input;
    const pending = typeof sessionId === "string" ? pendingAppTerminals.get(sessionId) : null;
    if (!await socketCan(socket, "projects.terminal", "app-terminal:error") || !pending || pending.socketId !== socket.id || typeof input !== "string" || input.length === 0 || input.length > 8_000) return;
    activeAgent?.emit("app-terminal:input", { sessionId, input });
  });
  socket.on("app-terminal:interrupt", async (sessionId) => {
    const pending = typeof sessionId === "string" ? pendingAppTerminals.get(sessionId) : null;
    if (await socketCan(socket, "projects.terminal", "app-terminal:error") && pending?.socketId === socket.id) activeAgent?.emit("app-terminal:interrupt", sessionId);
  });
  socket.on("app-terminal:close", async (sessionId) => {
    const pending = typeof sessionId === "string" ? pendingAppTerminals.get(sessionId) : null;
    if (!await socketCan(socket, "projects.terminal", "app-terminal:error") || !pending || pending.socketId !== socket.id) return;
    pendingAppTerminals.delete(sessionId);
    activeAgent?.emit("app-terminal:close", sessionId);
  });
  socket.on("disconnect", () => closeBrowserAppTerminals(socket.id));
  socket.on("monitoring:subscribe", async () => {
    if (!await socketCan(socket, "monitoring.view", "monitoring:error")) return;
    socket.join("monitoring");
    socket.emit("monitoring:status", monitoringStatus());
    if (latestMetrics) socket.emit("monitoring:metric", latestMetrics);
  });
  socket.on("database:create", async (request) => {
    if (!await socketCan(socket, "databases.manage", "database:result")) return;
    const databaseName = request?.databaseName;
    const username = request?.username;
    const password = request?.password;
    if (typeof databaseName !== "string" || databaseName.length > 64) return socket.emit("database:result", { ok: false, error: "Enter a valid database name." });
    if (typeof username !== "string" || typeof password !== "string") return socket.emit("database:result", { ok: false, error: "Enter a valid MySQL username and password." });
    if (!activeAgent?.connected) return socket.emit("database:result", { ok: false, error: "Server agent is offline." });
    const requestId = randomUUID();
    pendingDatabaseRequests.set(requestId, { socketId: socket.id, userId: socket.data.userId, userName: socket.data.userName, provider: "MYSQL" });
    activeAgent.emit("database:provision", { requestId, databaseName, username, password });
    socket.emit("database:queued");
    setTimeout(() => {
      if (pendingDatabaseRequests.delete(requestId)) io.to(socket.id).emit("database:result", { ok: false, error: "Server agent did not respond in time." });
    }, 30_000).unref();
  });
  socket.on("postgresql:create", async (request) => {
    if (!await socketCan(socket, "databases.manage", "postgresql:result")) return;
    const databaseName = request?.databaseName;
    const username = request?.username;
    const password = request?.password;
    if (typeof databaseName !== "string" || databaseName.length > 64) return socket.emit("postgresql:result", { ok: false, error: "Enter a valid database name." });
    if (typeof username !== "string" || typeof password !== "string") return socket.emit("postgresql:result", { ok: false, error: "Enter a valid PostgreSQL username and password." });
    if (!activeAgent?.connected) return socket.emit("postgresql:result", { ok: false, error: "Server agent is offline." });
    const requestId = randomUUID();
    pendingDatabaseRequests.set(requestId, { socketId: socket.id, userId: socket.data.userId, userName: socket.data.userName, provider: "POSTGRESQL" });
    activeAgent.emit("postgresql:provision", { requestId, databaseName, username, password });
    socket.emit("postgresql:queued");
    setTimeout(() => {
      if (pendingDatabaseRequests.delete(requestId)) io.to(socket.id).emit("postgresql:result", { ok: false, error: "Server agent did not respond in time." });
    }, 30_000).unref();
  });
  socket.on("database:sync", async (provider) => {
    if (!await socketCan(socket, "databases.manage", "database:sync-result")) return;
    if (provider !== "MYSQL" && provider !== "POSTGRESQL") return socket.emit("database:sync-result", { ok: false, error: "Invalid database provider." });
    if (!activeAgent?.connected) return socket.emit("database:sync-result", { ok: false, error: "Server agent is offline." });
    try {
      const databases = await prisma.managedDatabase.findMany({ where: { provider }, select: { id: true, name: true } });
      const requestId = randomUUID();
      pendingDatabaseSyncs.set(requestId, { socketId: socket.id, provider, databases });
      activeAgent.emit("database:sync", { requestId, provider, names: databases.map((database) => database.name) });
      socket.emit("database:sync-started");
      setTimeout(() => {
        if (pendingDatabaseSyncs.delete(requestId)) io.to(socket.id).emit("database:sync-result", { ok: false, error: "Server agent did not respond in time." });
      }, 30_000).unref();
    } catch (error) {
      console.error("Unable to start database sync", error);
      socket.emit("database:sync-result", { ok: false, error: "Unable to read InfraDesk database records." });
    }
  });
  socket.on("database:inventory", async (provider) => {
    if (!await socketCan(socket, "databases.view", "database:inventory-result")) return;
    if (provider !== "MYSQL" && provider !== "POSTGRESQL") return socket.emit("database:inventory-result", { ok: false, error: "Invalid database provider." });
    if (!activeAgent?.connected) return socket.emit("database:inventory-result", { ok: false, error: "Server agent is offline." });
    const requestId = randomUUID();
    pendingDatabaseInventories.set(requestId, { socketId: socket.id, provider });
    activeAgent.emit("database:inventory", { requestId, provider });
    setTimeout(() => {
      if (pendingDatabaseInventories.delete(requestId)) io.to(socket.id).emit("database:inventory-result", { ok: false, error: "Server agent did not respond in time." });
    }, 30_000).unref();
  });
  socket.on("database:delete", async (request) => {
    if (!await socketCan(socket, "databases.manage", "database:delete-result")) return;
    const { id, provider } = request ?? {};
    if (typeof id !== "string" || (provider !== "MYSQL" && provider !== "POSTGRESQL")) return socket.emit("database:delete-result", { ok: false, error: "Invalid database deletion request." });
    if (!activeAgent?.connected) return socket.emit("database:delete-result", { ok: false, error: "Server agent is offline." });
    try {
      const database = await prisma.managedDatabase.findFirst({ where: { id, provider }, select: { id: true, name: true, dbUser: true } });
      if (!database) return socket.emit("database:delete-result", { ok: false, error: "Managed database record not found." });
      const requestId = randomUUID();
      pendingDatabaseDeletions.set(requestId, { socketId: socket.id, provider, databaseId: database.id, databaseName: database.name, userId: socket.data.userId, userName: socket.data.userName });
      activeAgent.emit("database:delete", { requestId, provider, databaseName: database.name, username: database.dbUser });
      socket.emit("database:delete-started", { id });
      setTimeout(() => {
        if (pendingDatabaseDeletions.delete(requestId)) io.to(socket.id).emit("database:delete-result", { ok: false, error: "Server agent did not respond in time." });
      }, 30_000).unref();
    } catch (error) {
      console.error("Unable to start database deletion", error);
      socket.emit("database:delete-result", { ok: false, error: "Unable to read the managed database record." });
    }
  });
  socket.on("repository:clone", async (repositoryId) => {
    if (!await socketCan(socket, "projects.create", "repository:result") || typeof repositoryId !== "string") return socket.emit("repository:result", { ok: false, error: "Invalid repository import request." });
    if (!activeAgent?.connected) return socket.emit("repository:result", { ok: false, error: "Server agent is offline." });
    const repository = await prisma.repository.findUnique({ where: { id: repositoryId } });
    if (!repository) return socket.emit("repository:result", { ok: false, error: "Repository was not found." });
    let token; try { token = repository.repositoryTokenCiphertext ? decryptProjectEnvironment(repository.repositoryTokenCiphertext) : undefined; } catch { return socket.emit("repository:result", { ok: false, error: "Unable to decrypt private repository token." }); }
    const requestId = randomUUID(); pendingRepositoryRequests.set(requestId, { socketId: socket.id, importRepositoryId: repository.id });
    activeAgent.emit("repository:clone", { requestId, repository: { id: repository.id, localPath: repository.localPath, repositoryUrl: repository.repositoryUrl, branch: repository.branch, token } }); socket.emit("repository:started");
    setTimeout(() => {
      const pending = pendingRepositoryRequests.get(requestId);
      if (!pending) return;
      pendingRepositoryRequests.delete(requestId);
      if (pending.importRepositoryId) void prisma.repository.delete({ where: { id: pending.importRepositoryId } }).catch((error) => console.error("Unable to remove timed-out repository import", error));
      io.to(socket.id).emit("repository:result", { ok: false, error: "Repository agent did not respond in time. The incomplete import was removed." });
    }, 60_000).unref();
  });
  socket.on("repository:import", async (request) => {
    if (!await socketCan(socket, "projects.create", "repository:result")) return;
    if (!activeAgent?.connected) return socket.emit("repository:result", { ok: false, error: "Server agent is offline." });
    const repositoryUrl = typeof request?.repositoryUrl === "string" ? request.repositoryUrl.trim() : "";
    const branch = typeof request?.branch === "string" ? request.branch.trim() : "";
    const visibility = request?.visibility;
    const token = typeof request?.token === "string" ? request.token.trim() : "";
    const identity = parseGitHubRepository(repositoryUrl);
    if (!identity || !branch || branch.length > 120 || !["PUBLIC", "PRIVATE"].includes(visibility)) return socket.emit("repository:result", { ok: false, error: "Enter a valid GitHub repository URL, branch and repository type." });
    if (visibility === "PRIVATE" && !token) return socket.emit("repository:result", { ok: false, error: "A private repository token is required." });
    const existing = await prisma.repository.findUnique({ where: { githubOwner_repositorySlug: { githubOwner: identity.githubOwner, repositorySlug: identity.repositorySlug } }, select: { githubOwner: true, repositorySlug: true } });
    if (existing) return socket.emit("repository:result", { ok: false, error: `Repository ${existing.githubOwner}/${existing.repositorySlug} is already imported.` });
    const id = randomUUID();
    const importRepository = { id, name: identity.repositorySlug, ...identity, repositoryUrl, branch, repositoryTokenCiphertext: visibility === "PRIVATE" ? encryptProjectSecret(token) : null, createdById: socket.data.userId };
    const requestId = randomUUID();
    pendingRepositoryRequests.set(requestId, { socketId: socket.id, importRepository });
    activeAgent.emit("repository:clone", { requestId, repository: { id, localPath: identity.localPath, repositoryUrl, branch, token: visibility === "PRIVATE" ? token : undefined } });
    socket.emit("repository:started");
    setTimeout(() => {
      const pending = pendingRepositoryRequests.get(requestId); if (!pending) return;
      pendingRepositoryRequests.delete(requestId);
      io.to(socket.id).emit("repository:result", { ok: false, error: "Repository agent did not respond in time. No repository was saved." });
    }, 60_000).unref();
  });
  socket.on("repository:tree", async (repositoryId) => {
    if (!await socketCan(socket, "projects.view", "repository:tree-result") || typeof repositoryId !== "string" || !activeAgent?.connected) return socket.emit("repository:tree-result", { ok: false, error: "Repository or server agent is unavailable." });
    const repository = await prisma.repository.findUnique({ where: { id: repositoryId }, select: { id: true, localPath: true } });
    if (!repository) return socket.emit("repository:tree-result", { ok: false, error: "Repository was not found." });
    const requestId = randomUUID(); pendingRepositoryRequests.set(requestId, { socketId: socket.id }); activeAgent.emit("repository:tree", { requestId, repositoryId, repositoryLocalPath: repository.localPath });
  });
  socket.on("repository:file-read", async (request) => {
    const repositoryId = request?.repositoryId;
    const filePath = request?.filePath;
    if (!await socketCan(socket, "projects.view", "repository:file-result") || typeof repositoryId !== "string" || typeof filePath !== "string" || filePath.length > 500 || !activeAgent?.connected) return socket.emit("repository:file-result", { ok: false, error: "Repository file or server agent is unavailable." });
    try {
      const repository = await prisma.repository.findUnique({ where: { id: repositoryId }, select: { id: true, name: true, localPath: true } });
      if (!repository) return socket.emit("repository:file-result", { ok: false, error: "Repository was not found." });
      const requestId = randomUUID();
      pendingRepositoryFileRequests.set(requestId, { socketId: socket.id, operation: "read", filePath, repositoryName: repository.name, userId: socket.data.userId, userName: socket.data.userName });
      activeAgent.emit("repository:file-read", { requestId, repositoryId, repositoryLocalPath: repository.localPath, filePath });
      setTimeout(() => { if (pendingRepositoryFileRequests.delete(requestId)) io.to(socket.id).emit("repository:file-result", { requestId, ok: false, filePath, error: "Server agent did not respond in time." }); }, 30_000).unref();
    } catch (error) {
      console.error("Unable to request repository file", error);
      socket.emit("repository:file-result", { ok: false, error: "Unable to open repository file." });
    }
  });
  socket.on("repository:file-save", async (request) => {
    const repositoryId = request?.repositoryId;
    const filePath = request?.filePath;
    const content = request?.content;
    if (!await socketCan(socket, "projects.update", "repository:file-save-result") || typeof repositoryId !== "string" || typeof filePath !== "string" || typeof content !== "string" || filePath.length > 500 || Buffer.byteLength(content, "utf8") > 1_000_000 || !activeAgent?.connected) return socket.emit("repository:file-save-result", { ok: false, error: "Repository file, content, or server agent is unavailable." });
    try {
      const repository = await prisma.repository.findUnique({ where: { id: repositoryId }, select: { id: true, name: true, localPath: true } });
      if (!repository) return socket.emit("repository:file-save-result", { ok: false, error: "Repository was not found." });
      const requestId = randomUUID();
      pendingRepositoryFileRequests.set(requestId, { socketId: socket.id, operation: "save", filePath, repositoryName: repository.name, userId: socket.data.userId, userName: socket.data.userName });
      activeAgent.emit("repository:file-save", { requestId, repositoryId, repositoryLocalPath: repository.localPath, filePath, content });
      setTimeout(() => { if (pendingRepositoryFileRequests.delete(requestId)) io.to(socket.id).emit("repository:file-save-result", { requestId, ok: false, filePath, error: "Server agent did not respond in time." }); }, 30_000).unref();
    } catch (error) {
      console.error("Unable to save repository file", error);
      socket.emit("repository:file-save-result", { ok: false, error: "Unable to save repository file." });
    }
  });
  socket.on("repository:delete", async (repositoryId) => {
    if (!await socketCan(socket, "projects.delete", "repository:delete-result") || typeof repositoryId !== "string") return socket.emit("repository:delete-result", { ok: false, error: "Invalid repository deletion request." });
    if (!activeAgent?.connected) return socket.emit("repository:delete-result", { ok: false, error: "Server agent is offline." });
    const repository = await prisma.repository.findUnique({ where: { id: repositoryId }, select: { id: true, localPath: true, applications: { select: { id: true } } } });
    if (!repository) return socket.emit("repository:delete-result", { ok: false, error: "Repository was not found." });
    const applicationIds = repository.applications.map((app) => app.id);
    closeProjectAppTerminals(applicationIds);
    const requestId = randomUUID(); pendingRepositoryRequests.set(requestId, { socketId: socket.id, repositoryId: repository.id }); activeAgent.emit("repository:delete", { requestId, repositoryId: repository.id, repositoryLocalPath: repository.localPath, applicationIds }); socket.emit("repository:delete-started");
    setTimeout(() => { if (pendingRepositoryRequests.delete(requestId)) io.to(socket.id).emit("repository:delete-result", { ok: false, error: "Server agent did not respond in time." }); }, 30_000).unref();
  });
  socket.on("project:deploy", async (projectId) => {
    if (!await socketCan(socket, "projects.deploy", "project:result")) return;
    if (typeof projectId !== "string" || !activeAgent?.connected) return socket.emit("project:result", { ok: false, error: "Project or server agent is unavailable." });
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { environmentVariables: true, repository: true } });
    if (!project || !["NEXTJS", "NODE", "VITE", "REACT", "PYTHON"].includes(project.runtime)) return socket.emit("project:result", { ok: false, error: "This project runtime is not supported." });
    let environment;
    try { environment = Object.fromEntries(project.environmentVariables.map((entry) => [entry.key, decryptProjectEnvironment(entry.valueCiphertext)])); }
    catch (error) { return socket.emit("project:result", { ok: false, error: error instanceof Error ? error.message : "Unable to decrypt project environment variables." }); }
    const deployment = await prisma.projectDeployment.create({ data: { projectId } });
    pendingDeployments.set(deployment.id, { socketId: socket.id, projectId, output: "" });
    let repositoryToken;
    try { repositoryToken = project.repository.repositoryTokenCiphertext ? decryptProjectEnvironment(project.repository.repositoryTokenCiphertext) : undefined; }
    catch { return socket.emit("project:result", { ok: false, error: "Unable to decrypt the private repository token." }); }
    activeAgent.emit("project:deploy", { deploymentId: deployment.id, project: { id: project.id, repositoryId: project.repositoryId, repositoryLocalPath: project.repository.localPath, name: project.name, repositoryUrl: project.repository.repositoryUrl, repositoryToken, repositoryPath: project.repositoryPath, branch: project.repository.branch, runtime: project.runtime, port: project.port, pythonModule: project.pythonModule }, environment });
    socket.emit("project:started", { deploymentId: deployment.id });
  });
  socket.on("domain:deploy", async (projectId) => {
    if (!await socketCan(socket, "nginx.manage", "domain:result")) return;
    if (typeof projectId !== "string" || !activeAgent?.connected) return socket.emit("domain:result", { ok: false, error: "Project or server agent is unavailable." });
    try {
      const project = await prisma.project.findUnique({ where: { id: projectId }, include: { repository: { select: { localPath: true } } } });
      const validDomain = typeof project?.domain === "string" && /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(project.domain);
      if (!project || !validDomain || !["NEXTJS", "NODE", "VITE", "REACT", "PYTHON"].includes(project.runtime)) return socket.emit("domain:result", { ok: false, error: "This project needs a valid domain and a supported runtime before publishing." });
      const requestId = randomUUID();
      await prisma.project.update({ where: { id: project.id }, data: { domainStatus: "DEPLOYING", domainError: null } });
      pendingDomainDeployments.set(requestId, { socketId: socket.id, projectId: project.id, output: "" });
      activeAgent.emit("nginx:deploy", { requestId, project: { id: project.id, repositoryId: project.repositoryId, repositoryLocalPath: project.repository.localPath, domain: project.domain, repositoryPath: project.repositoryPath, port: project.port, runtime: project.runtime } });
      socket.emit("domain:started", { requestId });
    } catch (error) {
      console.error("Unable to publish domain", error);
      socket.emit("domain:result", { ok: false, error: "Unable to start Nginx deployment." });
    }
  });
  socket.on("project:control", async (request) => {
    const action = request?.action;
    const projectId = request?.projectId;
    if (!await socketCan(socket, "projects.deploy", "project:control-result")) return;
    if (typeof projectId !== "string" || !["start", "stop", "restart", "logs", "status"].includes(action) || !activeAgent?.connected) return socket.emit("project:control-result", { ok: false, error: "Project action or server agent is unavailable." });
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, runtime: true } });
    if (!project) return socket.emit("project:control-result", { ok: false, error: "Project was not found." });
    if (["VITE", "REACT"].includes(project.runtime)) return socket.emit("project:control-result", { ok: false, error: "Static projects are served by Nginx and do not have a PM2 process." });
    const requestId = randomUUID();
    pendingProjectControls.set(requestId, { socketId: socket.id, action, output: "" });
    activeAgent.emit("project:control", { requestId, projectId, action });
    socket.emit("project:control-started", { requestId, action });
  });
  socket.on("ssl:issue", async (projectId) => {
    if (!await socketCan(socket, "nginx.manage", "ssl:result")) return;
    if (typeof projectId !== "string" || !activeAgent?.connected) return socket.emit("ssl:result", { ok: false, error: "Project or server agent is unavailable." });
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project?.domain || project.domainStatus !== "LIVE") return socket.emit("ssl:result", { ok: false, error: "Publish the domain through Nginx before issuing SSL." });
    const requestId = randomUUID();
    await prisma.project.update({ where: { id: project.id }, data: { sslStatus: "ISSUING", sslError: null } });
    pendingSslRequests.set(requestId, { socketId: socket.id, projectId: project.id, output: "" });
    activeAgent.emit("ssl:issue", { requestId, domain: project.domain });
    socket.emit("ssl:started", { requestId });
  });
});

server.listen(port, hostname, () => console.log(`> Ready on http://${hostname ?? "localhost"}:${port}`));

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  io.close();
  await prisma.$disconnect().catch((error) => console.error("Unable to disconnect Prisma", error));
  server.close((error) => process.exit(error ? 1 : 0));
  // Next dev can retain file watchers on Windows. Never leave a second dev server behind.
  setTimeout(() => process.exit(0), 3_000).unref();
}

process.once("SIGINT", () => { void shutdown(); });
process.once("SIGTERM", () => { void shutdown(); });
