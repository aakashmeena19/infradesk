import { NextRequest, NextResponse } from "next/server";
import { requireApiPermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const auth = await requireApiPermission(request, "projects.view");
  if (auth.response) return auth.response;
  const data = await prisma.project.findMany({ orderBy: { createdAt: "desc" }, include: { repository: { select: { name: true, repositoryUrl: true, branch: true } } } });
  return NextResponse.json({ data: data.map((project) => ({ ...project, createdAt: project.createdAt.toISOString(), updatedAt: project.updatedAt.toISOString(), lastDeployedAt: project.lastDeployedAt?.toISOString() ?? null })) });
}
