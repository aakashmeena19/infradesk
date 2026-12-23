import { NextRequest, NextResponse } from "next/server";
import { requireApiPermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const auth = await requireApiPermission(request, "monitoring.view");
  if (auth.response) return auth.response;

  const [heartbeat, metrics] = await Promise.all([
    prisma.serverHeartbeat.findUnique({ where: { id: "primary" } }),
    prisma.serverMetric.findMany({ orderBy: { createdAt: "desc" }, take: 120 }),
  ]);
  const lastSeen = heartbeat?.lastSeenAt ?? null;
  const isOnline = Boolean(heartbeat?.isOnline && lastSeen && Date.now() - lastSeen.getTime() < 45_000);

  return NextResponse.json({
    heartbeat: heartbeat ? {
      hostname: heartbeat.hostname,
      platform: heartbeat.platform,
      release: heartbeat.release,
      architecture: heartbeat.architecture,
      workingDirectory: heartbeat.workingDirectory,
      cpuCores: heartbeat.cpuCores,
      uptimeSeconds: heartbeat.uptimeSeconds,
      isOnline,
      lastSeenAt: heartbeat.lastSeenAt.toISOString(),
    } : null,
    metrics: metrics.reverse().map((metric) => ({
      cpuPercent: metric.cpuPercent,
      ramTotalBytes: Number(metric.ramTotalBytes),
      ramUsedBytes: Number(metric.ramUsedBytes),
      diskTotalBytes: metric.diskTotalBytes === null ? null : Number(metric.diskTotalBytes),
      diskUsedBytes: metric.diskUsedBytes === null ? null : Number(metric.diskUsedBytes),
      diskFreeBytes: metric.diskFreeBytes === null ? null : Number(metric.diskFreeBytes),
      uptimeSeconds: metric.uptimeSeconds,
      createdAt: metric.createdAt.toISOString(),
    })),
  });
}
