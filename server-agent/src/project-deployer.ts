import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { config } from "./config.js";
import { ensureRepositoryDirectory } from "./repository-path.js";

type Project = { id: string; repositoryId: string; repositoryLocalPath: string; name: string; repositoryUrl: string; repositoryToken?: string; repositoryPath?: string; branch: string; runtime: "NEXTJS" | "NODE" | "VITE" | "REACT" | "PYTHON"; port: number | null; pythonModule?: string | null };
type Output = (text: string) => void;

function run(command: string, args: string[], cwd: string, output: Output, env: NodeJS.ProcessEnv = process.env, displayArgs: string[] = args, timeoutMs = 15 * 60_000) {
  return new Promise<void>((resolve, reject) => {
    output(`\n$ ${command} ${displayArgs.join(" ")}\n`);
    const child = spawn(command, args, { cwd, env, shell: false, windowsHide: true });
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      error ? reject(error) : resolve();
    };
    const timeout = setTimeout(() => {
      child.kill();
      finish(new Error(`${command} exceeded the ${Math.round(timeoutMs / 60_000)} minute deployment timeout.`));
    }, timeoutMs);
    child.stdout.on("data", (data) => output(data.toString()));
    child.stderr.on("data", (data) => output(data.toString()));
    child.on("error", (error) => finish(error));
    child.on("close", (code) => code === 0 ? finish() : finish(new Error(`${command} exited with code ${code}`)));
  });
}

function authenticatedRepositoryUrl(repositoryUrl: string, token?: string) {
  if (!token) return repositoryUrl;
  const url = new URL(repositoryUrl);
  if (url.protocol !== "https:") throw new Error("Private repository tokens require an HTTPS Git URL.");
  url.username = "x-access-token";
  url.password = token;
  return url.toString();
}

export async function deployProject(project: Project, output: Output, environment: Record<string, string> = {}) {
  const root = path.resolve(config.projectsRootDirectory);
  const directory = await ensureRepositoryDirectory({ id: project.repositoryId, localPath: project.repositoryLocalPath });
  const remoteUrl = authenticatedRepositoryUrl(project.repositoryUrl, project.repositoryToken);
  await fs.mkdir(root, { recursive: true });
  let repositoryExists = true;
  try { await fs.access(path.join(directory, ".git")); } catch { repositoryExists = false; }
  if (repositoryExists) {
    await run("git", ["fetch", remoteUrl, project.branch], directory, output, process.env, ["fetch", "origin", project.branch]);
    await run("git", ["reset", "--hard", "FETCH_HEAD"], directory, output);
  } else {
    await run("git", ["clone", "--branch", project.branch, "--single-branch", remoteUrl, directory], root, output, process.env, ["clone", "--branch", project.branch, "--single-branch", project.repositoryUrl, directory]);
    await run("git", ["remote", "set-url", "origin", project.repositoryUrl], directory, output);
  }
  const applicationDirectory = path.resolve(directory, project.repositoryPath ?? ".");
  if (applicationDirectory !== directory && !applicationDirectory.startsWith(`${directory}${path.sep}`)) throw new Error("Repository subdirectory escapes the cloned repository.");
  await fs.access(applicationDirectory);
  output(`Application directory: ${applicationDirectory}\n`);
  if (project.runtime === "PYTHON") {
    if (!project.port || !project.pythonModule) throw new Error("Python projects require a port and ASGI module.");
    const venv = path.join(applicationDirectory, ".infradesk-venv");
    const python = process.platform === "win32" ? path.join(venv, "Scripts", "python.exe") : path.join(venv, "bin", "python");
    await run("python", ["-m", "venv", ".infradesk-venv"], applicationDirectory, output);
    await run(python, ["-m", "pip", "install", "-r", "requirements.txt"], applicationDirectory, output);
    const processName = `infradesk-${project.id}`;
    try { await run("pm2", ["delete", processName], applicationDirectory, output); } catch { output("No existing PM2 process to remove.\n"); }
    await run("pm2", ["start", python, "--name", processName, "--", "-m", "uvicorn", project.pythonModule, "--host", "127.0.0.1", "--port", String(project.port)], applicationDirectory, output, { ...process.env, ...environment, PORT: String(project.port) });
    await run("pm2", ["save"], applicationDirectory, output);
    return applicationDirectory;
  }
  // Never use the user's shared Windows npm cache. A broken cache there can make every
  // deployment hang or fail. The managed cache is outside each cloned repository.
  const npmCache = path.join(root, ".infradesk-cache", "npm", project.repositoryId);
  await fs.mkdir(npmCache, { recursive: true });
  const npmOptions = ["--no-audit", "--no-fund", "--cache", npmCache];
  try {
    await run("npm", ["ci", ...npmOptions], applicationDirectory, output);
  } catch (error) {
    output(`npm ci failed (${error instanceof Error ? error.message : "unknown error"}). Retrying with npm install.\n`);
    await run("npm", ["install", ...npmOptions], applicationDirectory, output);
  }
  const processEnvironment = { ...process.env, ...environment, ...(project.port ? { PORT: String(project.port) } : {}) };
  await run("npm", ["run", "build"], applicationDirectory, output, processEnvironment);
  if (project.runtime === "VITE" || project.runtime === "REACT") {
    const candidates = project.runtime === "VITE" ? ["dist"] : ["dist", "build"];
    let outputDirectory: string | null = null;
    for (const candidate of candidates) { try { await fs.access(path.join(applicationDirectory, candidate)); outputDirectory = candidate; break; } catch {} }
    if (!outputDirectory) throw new Error(`Static build output was not found. Expected ${candidates.join(" or ")}/.`);
    output(`Static site build complete in ${outputDirectory}/. Publish its domain through Nginx.\n`);
    return applicationDirectory;
  }
  if (!project.port) throw new Error("Server port is required for this runtime.");
  const processName = `infradesk-${project.id}`;
  try { await run("pm2", ["delete", processName], applicationDirectory, output); } catch { output("No existing PM2 process to remove.\n"); }
  const args = project.runtime === "NEXTJS" ? ["start", "npm", "--name", processName, "--", "run", "start", "--", "-p", String(project.port)] : ["start", "npm", "--name", processName, "--", "run", "start"];
  await run("pm2", args, applicationDirectory, output, processEnvironment);
  await run("pm2", ["save"], applicationDirectory, output);
  return applicationDirectory;
}
