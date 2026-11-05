import fs from "node:fs/promises";
import path from "node:path";
import { config } from "./config.js";

export type RepositoryLocation = { id: string; localPath: string };

function safeIdentifier(value: string) {
  return /^[a-z0-9-]+$/i.test(value);
}

export function repositoryDirectory({ id, localPath }: RepositoryLocation) {
  if (!safeIdentifier(id) || !/^[a-z0-9-]+\/[a-z0-9._-]+$/i.test(localPath)) throw new Error("Invalid repository location.");
  const root = path.resolve(config.projectsRootDirectory);
  const directory = path.resolve(root, ...localPath.split("/"));
  if (!directory.startsWith(`${root}${path.sep}`)) throw new Error("Repository path escapes the configured projects directory.");
  return directory;
}

/** Moves pre-owner/slug UUID folders only when the readable destination is absent. */
export async function ensureRepositoryDirectory(repository: RepositoryLocation) {
  const directory = repositoryDirectory(repository);
  try {
    await fs.access(directory);
    return directory;
  } catch {}

  const root = path.resolve(config.projectsRootDirectory);
  const legacyDirectory = path.resolve(root, repository.id);
  try {
    await fs.access(legacyDirectory);
  } catch {
    return directory;
  }

  await fs.mkdir(path.dirname(directory), { recursive: true });
  try {
    await fs.rename(legacyDirectory, directory);
  } catch (error) {
    throw new Error(`Unable to move the legacy repository folder to ${repository.localPath}. Close terminals or editors using it and try again. ${error instanceof Error ? error.message : ""}`.trim());
  }
  return directory;
}
