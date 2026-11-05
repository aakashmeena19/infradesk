import { config } from "./config.js";
import { InteractiveTerminal } from "./interactive-terminal.js";
import { AppTerminalManager } from "./app-terminal-manager.js";
import { logger } from "./logger.js";
import { collectSystemMetrics } from "./system-metrics.js";
import { deleteMySqlDatabase, listAllMySqlDatabases, listMySqlDatabases, provisionDatabase } from "./database-manager.js";
import { deletePostgresDatabase, listAllPostgresDatabases, listPostgresDatabases, provisionPostgresDatabase } from "./postgresql-manager.js";
import { deployProject } from "./project-deployer.js";
import { deployNginxReverseProxy } from "./nginx-deployer.js";
import { controlProjectProcess, ProjectControlAction } from "./project-control.js";
import { issueCertificate } from "./ssl-manager.js";
import { cloneRepository, deleteRepository, getRepositoryTree } from "./repository-manager.js";
import { readRepositoryFile, saveRepositoryFile } from "./repository-file-manager.js";
import { io } from "socket.io-client";

export async function startAgent() {
  const socket = io(config.panelUrl, {
    transports: ["websocket"],
    auth: { role: "agent", secret: config.agentSecret, workingDirectory: config.commandWorkingDirectory },
    reconnection: true,
  });
  const terminal = new InteractiveTerminal({
    output: (content) => {
      if (socket.connected) socket.emit("agent:terminal-output", content);
    },
    ready: () => {
      if (socket.connected) socket.emit("agent:terminal-ready", { workingDirectory: config.commandWorkingDirectory });
    },
  });
  const appTerminals = new AppTerminalManager((event, payload) => {
    if (!socket.connected) return;
    if (event === "ready") socket.emit("agent:app-terminal-ready", payload);
    if (event === "output") socket.emit("agent:app-terminal-output", payload);
    if (event === "closed") socket.emit("agent:app-terminal-closed", payload);
  });

  let metricTimer: ReturnType<typeof setInterval> | null = null;
  const sendMetrics = async () => {
    try {
      const metrics = await collectSystemMetrics();
      if (socket.connected) socket.emit("agent:metrics", metrics);
    } catch (error) {
      logger.error(`Unable to collect system metrics: ${error instanceof Error ? error.message : "unknown error"}`);
    }
  };

  socket.on("connect", () => {
    logger.info(`InfraDesk agent connected to ${config.panelUrl}; working directory: ${config.commandWorkingDirectory}`);
    terminal.start();
    socket.emit("agent:terminal-ready", { workingDirectory: config.commandWorkingDirectory });
    void sendMetrics();
    if (!metricTimer) metricTimer = setInterval(() => { void sendMetrics(); }, 15_000);
  });

  socket.on("disconnect", (reason) => {
    logger.error(`WebSocket disconnected: ${reason}`);
    if (metricTimer) { clearInterval(metricTimer); metricTimer = null; }
    appTerminals.closeAll();
  });

  socket.on("connect_error", (error) => {
    logger.error(`WebSocket connection failed: ${error.message}`);
  });

  socket.on("terminal:input", (input: unknown) => {
    if (typeof input === "string" && input.length <= 8_000) terminal.write(input);
  });

  socket.on("terminal:interrupt", () => terminal.interrupt());

  socket.on("app-terminal:open", async (request: unknown) => {
    if (!request || typeof request !== "object") return;
    const { sessionId, repositoryId, repositoryLocalPath, repositoryPath } = request as { sessionId?: unknown; repositoryId?: unknown; repositoryLocalPath?: unknown; repositoryPath?: unknown };
    if (typeof sessionId !== "string" || typeof repositoryId !== "string" || typeof repositoryLocalPath !== "string" || typeof repositoryPath !== "string") return;
    try {
      await appTerminals.open(sessionId, { id: repositoryId, localPath: repositoryLocalPath }, repositoryPath);
    } catch (error) {
      if (socket.connected) socket.emit("agent:app-terminal-error", { sessionId, error: error instanceof Error ? error.message : "Unable to open application terminal." });
    }
  });

  socket.on("app-terminal:input", (request: unknown) => {
    if (!request || typeof request !== "object") return;
    const { sessionId, input } = request as { sessionId?: unknown; input?: unknown };
    if (typeof sessionId === "string" && typeof input === "string" && input.length > 0 && input.length <= 8_000) appTerminals.write(sessionId, input);
  });

  socket.on("app-terminal:interrupt", (sessionId: unknown) => {
    if (typeof sessionId === "string") appTerminals.interrupt(sessionId);
  });

  socket.on("app-terminal:close", (sessionId: unknown) => {
    if (typeof sessionId === "string") appTerminals.close(sessionId);
  });

  socket.on("database:provision", async (request: unknown) => {
    if (!request || typeof request !== "object" || typeof (request as { requestId?: unknown }).requestId !== "string" || typeof (request as { databaseName?: unknown }).databaseName !== "string") return;
    const { requestId, databaseName, username, password } = request as { requestId: string; databaseName: string; username: string; password: string };
    try {
      const database = await provisionDatabase(databaseName, username, password);
      if (socket.connected) socket.emit("agent:database-result", { requestId, ok: true, database });
    } catch (error) {
      if (socket.connected) socket.emit("agent:database-result", { requestId, ok: false, error: error instanceof Error ? error.message : "Database provisioning failed." });
    }
  });

  socket.on("postgresql:provision", async (request: unknown) => {
    if (!request || typeof request !== "object" || typeof (request as { requestId?: unknown }).requestId !== "string" || typeof (request as { databaseName?: unknown }).databaseName !== "string") return;
    const { requestId, databaseName, username, password } = request as { requestId: string; databaseName: string; username: string; password: string };
    try {
      const database = await provisionPostgresDatabase(databaseName, username, password);
      if (socket.connected) socket.emit("agent:postgresql-result", { requestId, ok: true, database });
    } catch (error) {
      if (socket.connected) socket.emit("agent:postgresql-result", { requestId, ok: false, error: error instanceof Error ? error.message : "PostgreSQL provisioning failed." });
    }
  });

  socket.on("database:sync", async (request: unknown) => {
    if (!request || typeof request !== "object") return;
    const { requestId, provider, names } = request as { requestId?: unknown; provider?: unknown; names?: unknown };
    if (typeof requestId !== "string" || !["MYSQL", "POSTGRESQL"].includes(String(provider)) || !Array.isArray(names) || names.some((name) => typeof name !== "string")) return;
    try {
      const existingNames = provider === "MYSQL" ? await listMySqlDatabases(names as string[]) : await listPostgresDatabases(names as string[]);
      if (socket.connected) socket.emit("agent:database-sync-result", { requestId, provider, ok: true, names: existingNames });
    } catch (error) {
      if (socket.connected) socket.emit("agent:database-sync-result", { requestId, provider, ok: false, error: error instanceof Error ? error.message : "Database sync failed." });
    }
  });

  socket.on("database:inventory", async (request: unknown) => {
    if (!request || typeof request !== "object") return;
    const { requestId, provider } = request as { requestId?: unknown; provider?: unknown };
    if (typeof requestId !== "string" || (provider !== "MYSQL" && provider !== "POSTGRESQL")) return;
    try {
      const names = provider === "MYSQL" ? await listAllMySqlDatabases() : await listAllPostgresDatabases();
      if (socket.connected) socket.emit("agent:database-inventory-result", { requestId, provider, ok: true, names });
    } catch (error) {
      if (socket.connected) socket.emit("agent:database-inventory-result", { requestId, provider, ok: false, error: error instanceof Error ? error.message : "Database inventory failed." });
    }
  });

  socket.on("database:delete", async (request: unknown) => {
    if (!request || typeof request !== "object") return;
    const { requestId, provider, databaseName, username } = request as { requestId?: unknown; provider?: unknown; databaseName?: unknown; username?: unknown };
    if (typeof requestId !== "string" || (provider !== "MYSQL" && provider !== "POSTGRESQL") || typeof databaseName !== "string" || typeof username !== "string") return;
    try {
      if (provider === "MYSQL") await deleteMySqlDatabase(databaseName, username); else await deletePostgresDatabase(databaseName, username);
      if (socket.connected) socket.emit("agent:database-delete-result", { requestId, provider, ok: true });
    } catch (error) {
      if (socket.connected) socket.emit("agent:database-delete-result", { requestId, provider, ok: false, error: error instanceof Error ? error.message : "Database deletion failed." });
    }
  });

  socket.on("repository:clone", async (request: unknown) => {
    if (!request || typeof request !== "object") return;
    const { requestId, repository } = request as { requestId?: unknown; repository?: { id?: unknown; localPath?: unknown; repositoryUrl?: unknown; branch?: unknown; token?: unknown } };
    if (typeof requestId !== "string" || !repository || typeof repository.id !== "string" || typeof repository.localPath !== "string" || typeof repository.repositoryUrl !== "string" || typeof repository.branch !== "string" || (repository.token !== undefined && typeof repository.token !== "string")) return;
    if (socket.connected) socket.emit("agent:repository-started", { requestId });
    let output = ""; const write = (text: string) => { output = `${output}${text}`.slice(-250_000); if (socket.connected) socket.emit("agent:repository-output", { requestId, text }); };
    try { const result = await cloneRepository({ id: repository.id, localPath: repository.localPath, repositoryUrl: repository.repositoryUrl, branch: repository.branch, token: repository.token }, write); if (socket.connected) socket.emit("agent:repository-result", { requestId, ok: true, files: result.files, applications: result.applications, output }); }
    catch (error) { if (socket.connected) socket.emit("agent:repository-result", { requestId, ok: false, output, error: error instanceof Error ? error.message : "Repository clone failed." }); }
  });
  socket.on("repository:tree", async (request: unknown) => {
    if (!request || typeof request !== "object" || typeof (request as { requestId?: unknown }).requestId !== "string" || typeof (request as { repositoryId?: unknown }).repositoryId !== "string" || typeof (request as { repositoryLocalPath?: unknown }).repositoryLocalPath !== "string") return;
    const { requestId, repositoryId, repositoryLocalPath } = request as { requestId: string; repositoryId: string; repositoryLocalPath: string };
    try { const result = await getRepositoryTree({ id: repositoryId, localPath: repositoryLocalPath }); if (socket.connected) socket.emit("agent:repository-tree-result", { requestId, ok: true, files: result.files, applications: result.applications }); }
    catch (error) { if (socket.connected) socket.emit("agent:repository-tree-result", { requestId, ok: false, error: error instanceof Error ? error.message : "Unable to read repository files." }); }
  });
  socket.on("repository:file-read", async (request: unknown) => {
    if (!request || typeof request !== "object") return;
    const { requestId, repositoryId, repositoryLocalPath, filePath } = request as { requestId?: unknown; repositoryId?: unknown; repositoryLocalPath?: unknown; filePath?: unknown };
    if (typeof requestId !== "string" || typeof repositoryId !== "string" || typeof repositoryLocalPath !== "string" || typeof filePath !== "string") return;
    try {
      const content = await readRepositoryFile({ id: repositoryId, localPath: repositoryLocalPath }, filePath);
      if (socket.connected) socket.emit("agent:repository-file-result", { requestId, ok: true, content });
    } catch (error) {
      if (socket.connected) socket.emit("agent:repository-file-result", { requestId, ok: false, error: error instanceof Error ? error.message : "Unable to read repository file." });
    }
  });
  socket.on("repository:file-save", async (request: unknown) => {
    if (!request || typeof request !== "object") return;
    const { requestId, repositoryId, repositoryLocalPath, filePath, content } = request as { requestId?: unknown; repositoryId?: unknown; repositoryLocalPath?: unknown; filePath?: unknown; content?: unknown };
    if (typeof requestId !== "string" || typeof repositoryId !== "string" || typeof repositoryLocalPath !== "string" || typeof filePath !== "string" || typeof content !== "string") return;
    try {
      await saveRepositoryFile({ id: repositoryId, localPath: repositoryLocalPath }, filePath, content);
      if (socket.connected) socket.emit("agent:repository-file-save-result", { requestId, ok: true });
    } catch (error) {
      if (socket.connected) socket.emit("agent:repository-file-save-result", { requestId, ok: false, error: error instanceof Error ? error.message : "Unable to save repository file." });
    }
  });
  socket.on("repository:delete", async (request: unknown) => {
    if (!request || typeof request !== "object") return; const { requestId, repositoryId, repositoryLocalPath, applicationIds } = request as { requestId?: unknown; repositoryId?: unknown; repositoryLocalPath?: unknown; applicationIds?: unknown };
    if (typeof requestId !== "string" || typeof repositoryId !== "string" || typeof repositoryLocalPath !== "string" || !Array.isArray(applicationIds) || applicationIds.some((id) => typeof id !== "string")) return;
    try { await deleteRepository({ id: repositoryId, localPath: repositoryLocalPath }, applicationIds); if (socket.connected) socket.emit("agent:repository-delete-result", { requestId, ok: true }); }
    catch (error) { if (socket.connected) socket.emit("agent:repository-delete-result", { requestId, ok: false, error: error instanceof Error ? error.message : "Repository deletion failed." }); }
  });

  socket.on("project:deploy", async (request: unknown) => {
    if (!request || typeof request !== "object" || typeof (request as { deploymentId?: unknown }).deploymentId !== "string" || !(request as { project?: unknown }).project) return;
    const { deploymentId, project, environment } = request as { deploymentId: string; project: Parameters<typeof deployProject>[0]; environment?: Record<string, string> };
    let output = "";
    const write = (text: string) => { output = `${output}${text}`.slice(-250_000); if (socket.connected) socket.emit("agent:project-output", { deploymentId, text }); };
    try { const directory = await deployProject(project, write, environment ?? {}); if (socket.connected) socket.emit("agent:project-result", { deploymentId, ok: true, directory, output }); }
    catch (error) { if (socket.connected) socket.emit("agent:project-result", { deploymentId, ok: false, output, error: error instanceof Error ? error.message : "Deployment failed." }); }
  });

  socket.on("project:control", async (request: unknown) => {
    if (!request || typeof request !== "object" || typeof (request as { requestId?: unknown }).requestId !== "string" || typeof (request as { projectId?: unknown }).projectId !== "string") return;
    const { requestId, projectId, action } = request as { requestId: string; projectId: string; action: ProjectControlAction };
    if (!["start", "stop", "restart", "logs", "status"].includes(action)) return;
    let output = "";
    const write = (text: string) => { output = `${output}${text}`.slice(-250_000); if (socket.connected) socket.emit("agent:project-control-output", { requestId, text }); };
    try { await controlProjectProcess(projectId, action, write); if (socket.connected) socket.emit("agent:project-control-result", { requestId, ok: true, output }); }
    catch (error) { if (socket.connected) socket.emit("agent:project-control-result", { requestId, ok: false, output, error: error instanceof Error ? error.message : "PM2 command failed." }); }
  });

  socket.on("ssl:issue", async (request: unknown) => {
    if (!request || typeof request !== "object" || typeof (request as { requestId?: unknown }).requestId !== "string" || typeof (request as { domain?: unknown }).domain !== "string") return;
    const { requestId, domain } = request as { requestId: string; domain: string };
    let output = "";
    const write = (text: string) => { output = `${output}${text}`.slice(-250_000); if (socket.connected) socket.emit("agent:ssl-output", { requestId, text }); };
    try { await issueCertificate(domain, write); if (socket.connected) socket.emit("agent:ssl-result", { requestId, ok: true, output }); }
    catch (error) { if (socket.connected) socket.emit("agent:ssl-result", { requestId, ok: false, output, error: error instanceof Error ? error.message : "SSL certificate issuance failed." }); }
  });

  socket.on("nginx:deploy", async (request: unknown) => {
    if (!request || typeof request !== "object" || typeof (request as { requestId?: unknown }).requestId !== "string" || !(request as { project?: unknown }).project) return;
    const { requestId, project } = request as { requestId: string; project: Parameters<typeof deployNginxReverseProxy>[0] };
    let output = "";
    const write = (text: string) => { output = `${output}${text}`.slice(-250_000); if (socket.connected) socket.emit("agent:nginx-output", { requestId, text }); };
    try { const file = await deployNginxReverseProxy(project, write); if (socket.connected) socket.emit("agent:nginx-result", { requestId, ok: true, file, output }); }
    catch (error) { if (socket.connected) socket.emit("agent:nginx-result", { requestId, ok: false, output, error: error instanceof Error ? error.message : "Nginx deployment failed." }); }
  });

  await new Promise<void>(() => undefined);
}
