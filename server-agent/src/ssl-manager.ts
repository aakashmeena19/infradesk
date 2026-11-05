import { spawn } from "node:child_process";
import { config } from "./config.js";

type Output = (text: string) => void;

function run(args: string[], output: Output) {
  return new Promise<void>((resolve, reject) => {
    output(`\n$ ${config.certbot.executable} ${args.join(" ")}\n`);
    const child = spawn(config.certbot.executable, args, { shell: false, windowsHide: true });
    child.stdout.on("data", (data) => output(data.toString()));
    child.stderr.on("data", (data) => output(data.toString()));
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(`certbot exited with code ${code}`)));
  });
}

export async function issueCertificate(domain: string, output: Output) {
  if (!config.certbot.email) throw new Error("CERTBOT_EMAIL is required before issuing SSL certificates.");
  await run(["--nginx", "--non-interactive", "--agree-tos", "--email", config.certbot.email, "--redirect", "-d", domain], output);
}
