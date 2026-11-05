import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { config } from "./config.js";
import { ensureRepositoryDirectory, repositoryDirectory, RepositoryLocation } from "./repository-path.js";

type Repository = RepositoryLocation & { repositoryUrl: string; branch: string; token?: string };
type Output = (text: string) => void;
export type RepositoryNode = { name: string; path: string; type: "file" | "directory"; children?: RepositoryNode[] };
export type DetectedApplication = { path: string; runtime: "NEXTJS" | "NODE" | "VITE" | "REACT" | "PYTHON"; reason: string };

function run(args: string[], cwd: string, output: Output, shown = args) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn("git", args, { cwd, shell: false, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "Never" } });
    output(`\n$ git ${shown.join(" ")}\n`);
    child.stdout.on("data", (data) => output(data.toString()));
    child.stderr.on("data", (data) => output(data.toString()));
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(`git exited with code ${code}. If this is a private repository, select Private and provide a valid token.`)));
  });
}

function remoteUrl(url: string, token?: string) {
  if (!token) return url;
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("Private repository tokens require an HTTPS repository URL.");
  parsed.username = "x-access-token";
  parsed.password = token;
  return parsed.toString();
}

async function tree(directory: string, relative = "", depth = 0): Promise<RepositoryNode[]> {
  if (depth > 5) return [];
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const ignored = new Set([".git", "node_modules", ".next", "dist", "build", ".infradesk-venv"]);
  const nodes: RepositoryNode[] = [];
  for (const entry of entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))) {
    if (ignored.has(entry.name)) continue;
    const nextPath = relative ? `${relative}/${entry.name}` : entry.name;
    const node: RepositoryNode = { name: entry.name, path: nextPath, type: entry.isDirectory() ? "directory" : "file" };
    if (entry.isDirectory()) node.children = await tree(path.join(directory, entry.name), nextPath, depth + 1);
    nodes.push(node);
  }
  return nodes;
}

async function scan(directory: string, relative = "", depth = 0): Promise<DetectedApplication[]> {
  if (depth > 4) return [];
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const names = new Set(entries.map((entry) => entry.name));
  const ignored = new Set([".git", "node_modules", ".next", "dist", "build", ".infradesk-venv"]);
  const found: DetectedApplication[] = [];
  let runtime: DetectedApplication["runtime"] | null = null;
  let reason = "";
  if (names.has("package.json")) {
    const packageText = await fs.readFile(path.join(directory, "package.json"), "utf8").catch(() => "");
    if (/"next"\s*:/.test(packageText) || [...names].some((name) => name.startsWith("next.config."))) { runtime = "NEXTJS"; reason = "next.config or Next.js dependency"; }
    else if (names.has("vite.config.ts") || names.has("vite.config.js") || /"vite"\s*:/.test(packageText)) { runtime = "VITE"; reason = "Vite configuration or dependency"; }
    else if (/"react"\s*:/.test(packageText)) { runtime = "REACT"; reason = "React dependency"; }
    else { runtime = "NODE"; reason = "package.json"; }
  } else if (names.has("requirements.txt") || names.has("pyproject.toml")) { runtime = "PYTHON"; reason = names.has("requirements.txt") ? "requirements.txt" : "pyproject.toml"; }
  if (runtime) found.push({ path: relative || ".", runtime, reason });
  for (const entry of entries) if (entry.isDirectory() && !ignored.has(entry.name)) found.push(...await scan(path.join(directory, entry.name), relative ? `${relative}/${entry.name}` : entry.name, depth + 1));
  return found;
}

export async function cloneRepository(repository: Repository, output: Output) {
  const root = path.resolve(config.projectsRootDirectory);
  const directory = await ensureRepositoryDirectory(repository);
  await fs.mkdir(root, { recursive: true });
  const url = remoteUrl(repository.repositoryUrl, repository.token);
  let exists = true;
  try { await fs.access(path.join(directory, ".git")); } catch { exists = false; }
  if (exists) {
    await run(["fetch", url, repository.branch], directory, output, ["fetch", "origin", repository.branch]);
    await run(["reset", "--hard", "FETCH_HEAD"], directory, output);
  } else {
    await fs.mkdir(path.dirname(directory), { recursive: true });
    try {
      await run(["clone", "--branch", repository.branch, "--single-branch", url, directory], root, output, ["clone", "--branch", repository.branch, "--single-branch", repository.repositoryUrl, repository.localPath]);
      await run(["remote", "set-url", "origin", repository.repositoryUrl], directory, output);
    } catch (error) {
      await fs.rm(directory, { recursive: true, force: true });
      throw error;
    }
  }
  return { files: await tree(directory), applications: await scan(directory) };
}

export async function getRepositoryTree(repository: RepositoryLocation) {
  const directory = await ensureRepositoryDirectory(repository);
  await fs.access(directory);
  return { files: await tree(directory), applications: await scan(directory) };
}

export async function deleteRepository(repository: RepositoryLocation, applicationIds: string[]) {
  const directory = repositoryDirectory(repository);
  if (applicationIds.some((id) => !/^[a-z0-9-]+$/i.test(id))) throw new Error("Invalid application deletion request.");
  for (const id of applicationIds) await new Promise<void>((resolve) => { const child = spawn("pm2", ["delete", `infradesk-${id}`], { shell: false, windowsHide: true }); child.on("error", () => resolve()); child.on("close", () => resolve()); });
  await fs.rm(directory, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  // A delete can be requested before an old UUID folder is first opened.
  const legacyDirectory = path.resolve(config.projectsRootDirectory, repository.id);
  if (legacyDirectory !== directory) await fs.rm(legacyDirectory, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}
