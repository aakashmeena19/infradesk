import { spawn } from "node:child_process";

export type ProjectControlAction = "start" | "stop" | "restart" | "logs" | "status";
type Output = (text: string) => void;

function run(args: string[], output: Output) {
  return new Promise<void>((resolve, reject) => {
    output(`\n$ pm2 ${args.join(" ")}\n`);
    const child = spawn("pm2", args, { shell: false, windowsHide: true });
    child.stdout.on("data", (data) => output(data.toString()));
    child.stderr.on("data", (data) => output(data.toString()));
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(`pm2 exited with code ${code}`)));
  });
}

export async function controlProjectProcess(projectId: string, action: ProjectControlAction, output: Output) {
  if (!/^[a-z0-9]+$/i.test(projectId)) throw new Error("Invalid project identifier.");
  const name = `infradesk-${projectId}`;
  if (action === "logs") return run(["logs", name, "--lines", "200", "--nostream"], output);
  if (action === "status") return run(["show", name], output);
  await run([action, name], output);
  await run(["save"], output);
}
