import { ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { config } from "./config.js";

type Callbacks = {
  output: (content: string) => void;
  ready: () => void;
};

export class InteractiveTerminal {
  private child: ChildProcessWithoutNullStreams | null = null;
  private restarting = false;
  private closedByOwner = false;

  constructor(private readonly callbacks: Callbacks, private readonly workingDirectory = config.commandWorkingDirectory) {}

  start() {
    if (this.child || this.restarting) return;

    this.child = process.platform === "win32"
      ? spawn("cmd.exe", ["/Q"], { cwd: this.workingDirectory })
      : spawn("bash", ["--noprofile", "--norc", "-i"], { cwd: this.workingDirectory });

    this.child.stdout.on("data", (chunk: Buffer) => this.callbacks.output(chunk.toString()));
    this.child.stderr.on("data", (chunk: Buffer) => this.callbacks.output(chunk.toString()));
    this.child.on("spawn", () => this.callbacks.ready());
    this.child.on("error", (error: Error) => this.callbacks.output(`\r\nUnable to start terminal: ${error.message}\r\n`));
    this.child.on("close", () => {
      this.child = null;
      if (this.closedByOwner) return;
      this.restarting = true;
      this.callbacks.output("\r\n^C — terminal restarted\r\n");
      setTimeout(() => {
        this.restarting = false;
        this.start();
      }, 150);
    });
  }

  write(input: string) {
    if (!this.child) {
      this.callbacks.output("\r\nTerminal is starting. Please try again.\r\n");
      return;
    }
    this.child.stdin.write(`${input}\n`);
  }

  interrupt() {
    if (!this.child) return;
    this.callbacks.output("\r\n^C\r\n");
    this.child.kill();
  }

  close() {
    this.closedByOwner = true;
    this.child?.kill();
    this.child = null;
  }
}
