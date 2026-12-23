import { NextRequest, NextResponse } from "next/server";
import { requireApiPermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const auth = await requireApiPermission(request, "dashboard.view");
  if (auth.response) return auth.response;

  const [heartbeat, metric, applications, managedDatabases, domains, activeSsl, failedDomains, recentActivity] = await Promise.all([
    prisma.serverHeartbeat.findUnique({ where: { id: "primary" } }),
    prisma.serverMetric.findFirst({ orderBy: { createdAt: "desc" } }),
    prisma.project.count(),
    prisma.managedDatabase.count(),
    prisma.project.count({ where: { domain: { not: null } } }),
    prisma.project.count({ where: { sslStatus: "ACTIVE" } }),
    prisma.project.count({ where: { domainStatus: "FAILED" } }),
    prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 6, select: { id: true, actorName: true, description: true, createdAt: true } }),
  ]);
  const lastSeenAt = heartbeat?.lastSeenAt ?? null;
  const isOnline = Boolean(heartbeat?.isOnline && lastSeenAt && Date.now() - lastSeenAt.getTime() < 45_000);

  return NextResponse.json({
    server: heartbeat ? { hostname: heartbeat.hostname, cpuCores: heartbeat.cpuCores, uptimeSeconds: heartbeat.uptimeSeconds, isOnline, lastSeenAt: heartbeat.lastSeenAt.toISOString() } : null,
    metric: metric ? { cpuPercent: metric.cpuPercent, ramTotalBytes: Number(metric.ramTotalBytes), ramUsedBytes: Number(metric.ramUsedBytes), diskTotalBytes: metric.diskTotalBytes === null ? null : Number(metric.diskTotalBytes), diskUsedBytes: metric.diskUsedBytes === null ? null : Number(metric.diskUsedBytes), diskFreeBytes: metric.diskFreeBytes === null ? null : Number(metric.diskFreeBytes), uptimeSeconds: metric.uptimeSeconds, createdAt: metric.createdAt.toISOString() } : null,
    summary: { applications, managedDatabases, domains, activeSsl, failedDomains },
    recentActivity: recentActivity.map((entry) => ({ ...entry, createdAt: entry.createdAt.toISOString() })),
  });
}
