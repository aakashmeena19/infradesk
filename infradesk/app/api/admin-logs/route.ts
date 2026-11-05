import { NextRequest, NextResponse } from "next/server";
import { pageParams, requirePermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const auth = await requirePermission("audit_logs.view");
  if (auth.response) return auth.response;
  const { page, pageSize, skip } = pageParams(request.nextUrl.searchParams.get("page"));
  const [total, logs] = await Promise.all([prisma.auditLog.count(), prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, skip, take: pageSize, select: { id: true, actorName: true, action: true, description: true, ipAddress: true, createdAt: true } })]);
  return NextResponse.json({ data: logs, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } });
}
