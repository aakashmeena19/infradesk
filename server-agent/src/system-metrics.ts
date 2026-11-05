import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { config } from "./config.js";

const execFileAsync = promisify(execFile);

export type SystemMetrics = {
  hostname: string;
  platform: string;
  release: string;
  architecture: string;
  workingDirectory: string;
  cpuCores: number;
  cpuPercent: number;
  ramTotalBytes: number;
  ramUsedBytes: number;
  diskTotalBytes: number | null;
  diskUsedBytes: number | null;
  diskFreeBytes: number | null;
  uptimeSeconds: number;
};

type CpuSample = { idle: number; total: number };
let previousCpu: CpuSample | null = null;

function readCpuSample(): CpuSample {
  return os.cpus().reduce((total, core) => {
    const all = Object.values(core.times).reduce((sum, value) => sum + value, 0);
    return { idle: total.idle + core.times.idle, total: total.total + all };
  }, { idle: 0, total: 0 });
}

function readCpuPercent() {
  const current = readCpuSample();
  const old = previousCpu;
  previousCpu = current;
  if (!old || current.total <= old.total) return 0;
  const totalDelta = current.total - old.total;
  const idleDelta = current.idle - old.idle;
  return Math.max(0, Math.min(100, Number((((totalDelta - idleDelta) / totalDelta) * 100).toFixed(1))));
}

async function readDisk() {
  try {
    if (process.platform === "win32") {
      const drive = path.parse(config.commandWorkingDirectory).root.replace(/\\$/, "");
      const command = `Get-CimInstance Win32_LogicalDisk -Filter \"DeviceID='${drive}'\" | Select-Object Size,FreeSpace | ConvertTo-Json -Compress`;
      const { stdout } = await execFileAsync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { timeout: 5_000, windowsHide: true });
      const data = JSON.parse(stdout) as { Size?: number; FreeSpace?: number };
      const total = Number(data.Size);
      const free = Number(data.FreeSpace);
      if (!Number.isFinite(total) || !Number.isFinite(free)) throw new Error("Invalid disk response");
      return { total, free, used: total - free };
    }

    const { stdout } = await execFileAsync("df", ["-Pk", config.commandWorkingDirectory], { timeout: 5_000 });
    const line = stdout.trim().split(/\r?\n/).at(-1)?.trim();
    const parts = line?.split(/\s+/) ?? [];
    const total = Number(parts[1]) * 1024;
    const used = Number(parts[2]) * 1024;
    const free = Number(parts[3]) * 1024;
    if (!Number.isFinite(total) || !Number.isFinite(used) || !Number.isFinite(free)) throw new Error("Invalid disk response");
    return { total, used, free };
  } catch {
    return null;
  }
}

export async function collectSystemMetrics(): Promise<SystemMetrics> {
  const disk = await readDisk();
  const ramTotalBytes = os.totalmem();
  return {
    hostname: os.hostname(),
    platform: process.platform,
    release: os.release(),
    architecture: os.arch(),
    workingDirectory: config.commandWorkingDirectory,
    cpuCores: os.cpus().length,
    cpuPercent: readCpuPercent(),
    ramTotalBytes,
    ramUsedBytes: ramTotalBytes - os.freemem(),
    diskTotalBytes: disk?.total ?? null,
    diskUsedBytes: disk?.used ?? null,
    diskFreeBytes: disk?.free ?? null,
    uptimeSeconds: Math.floor(os.uptime()),
  };
}
