import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ensureRepositoryDirectory, RepositoryLocation } from "./repository-path.js";

const MAX_FILE_BYTES = 1_000_000;

async function fileLocation(repository: RepositoryLocation, filePath: string) {
  if (typeof filePath !== "string" || !filePath || filePath.length > 500) throw new Error("Invalid file path.");
  const normalized = filePath.replaceAll("\\", "/");
  if (normalized.startsWith("/") || normalized.split("/").some((segment) => !segment || segment === "." || segment === "..")) throw new Error("Invalid file path.");
  const directory = await ensureRepositoryDirectory(repository);
  const target = path.resolve(directory, normalized);
  if (!target.startsWith(`${directory}${path.sep}`)) throw new Error("File path escapes the repository.");
  return target;
}

function ensureText(content: Buffer) {
  if (content.length > MAX_FILE_BYTES) throw new Error("Files larger than 1 MB cannot be edited in the panel.");
  if (content.includes(0)) throw new Error("Binary files cannot be edited in the panel.");
}

export async function readRepositoryFile(repository: RepositoryLocation, filePath: string) {
  const target = await fileLocation(repository, filePath);
  const stat = await fs.stat(target);
  if (!stat.isFile()) throw new Error("Selected path is not a file.");
  const content = await fs.readFile(target);
  ensureText(content);
  return content.toString("utf8");
}

export async function saveRepositoryFile(repository: RepositoryLocation, filePath: string, content: string) {
  if (typeof content !== "string" || Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) throw new Error("File content must be text under 1 MB.");
  const target = await fileLocation(repository, filePath);
  const stat = await fs.stat(target);
  if (!stat.isFile()) throw new Error("Selected path is not a file.");
  const current = await fs.readFile(target);
  ensureText(current);
  const temporary = `${target}.infradesk-${randomUUID()}.tmp`;
  await fs.writeFile(temporary, content, "utf8");
  await fs.rename(temporary, target);
}
