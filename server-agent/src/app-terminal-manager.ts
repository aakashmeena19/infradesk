import fs from "node:fs/promises";
import path from "node:path";
import { InteractiveTerminal } from "./interactive-terminal.js";
import { ensureRepositoryDirectory, RepositoryLocation } from "./repository-path.js";

type TerminalEvent = (event: "ready" | "output" | "closed", payload: { sessionId: string; workingDirectory?: string; content?: string }) => void;

type AppTerminal = {
  terminal: InteractiveTerminal;
  workingDirectory: string;
};

async function projectDirectory(repository: RepositoryLocation, repositoryPath: string) {
  const repositoryDirectory = await ensureRepositoryDirectory(repository);
  const directory = path.resolve(repositoryDirectory, repositoryPath || ".");

  if (directory !== repositoryDirectory && !directory.startsWith(`${repositoryDirectory}${path.sep}`)) {
    throw new Error("Invalid application directory.");
  }

  return directory;
}

export class AppTerminalManager {
  private readonly terminals = new Map<string, AppTerminal>();

  constructor(private readonly emit: TerminalEvent) {}

  async open(sessionId: string, repository: RepositoryLocation, repositoryPath: string) {
    this.close(sessionId);
    const workingDirectory = await projectDirectory(repository, repositoryPath);
    const stat = await fs.stat(workingDirectory).catch(() => null);
    if (!stat?.isDirectory()) throw new Error("The selected application folder does not exist on the server.");

    const terminal = new InteractiveTerminal({
      output: (content) => this.emit("output", { sessionId, content }),
      ready: () => this.emit("ready", { sessionId, workingDirectory }),
    }, workingDirectory);

    this.terminals.set(sessionId, { terminal, workingDirectory });
    terminal.start();
  }

  write(sessionId: string, input: string) {
    this.terminals.get(sessionId)?.terminal.write(input);
  }

  interrupt(sessionId: string) {
    this.terminals.get(sessionId)?.terminal.interrupt();
  }

  close(sessionId: string) {
    const active = this.terminals.get(sessionId);
    if (!active) return;
    active.terminal.close();
    this.terminals.delete(sessionId);
    this.emit("closed", { sessionId, workingDirectory: active.workingDirectory });
  }

  closeAll() {
    for (const sessionId of [...this.terminals.keys()]) this.close(sessionId);
  }
}
