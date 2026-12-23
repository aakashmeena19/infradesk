import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedMutation, requireApiPermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";

const domainSchema = z.string().trim().toLowerCase().min(3).max(253).regex(/^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, "Enter a valid domain or subdomain.");
const updateSchema = z.object({ domain: domainSchema.nullable() });

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiPermission(request, "projects.view");
  if (auth.response) return auth.response;
  const { id } = await context.params;
  const project = await prisma.project.findUnique({
    where: { id },
    include: {
      repository: { select: { repositoryUrl: true, branch: true } },
      deployments: { orderBy: { startedAt: "desc" }, take: 8 },
    },
  });
  if (!project) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
  return NextResponse.json({ data: {
    ...project, repositoryUrl: project.repository.repositoryUrl, branch: project.repository.branch,
    createdAt: project.createdAt.toISOString(), updatedAt: project.updatedAt.toISOString(), lastDeployedAt: project.lastDeployedAt?.toISOString() ?? null,
    deployments: project.deployments.map((deployment) => ({ ...deployment, startedAt: deployment.startedAt.toISOString(), finishedAt: deployment.finishedAt?.toISOString() ?? null })),
  } });
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiPermission(request, "nginx.manage");
  if (auth.response) return auth.response;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid domain." }, { status: 400 });
  const { id } = await context.params;
  try {
    const project = await prisma.project.update({ where: { id }, data: {
      domain: parsed.data.domain,
      domainStatus: "NOT_DEPLOYED",
      domainError: null,
      domainDeployedAt: null,
      sslStatus: "NOT_CONFIGURED",
      sslError: null,
      sslIssuedAt: null,
    } });
    return NextResponse.json({ data: { id: project.id, domain: project.domain } });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2025") return NextResponse.json({ error: "Application was not found." }, { status: 404 });
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") return NextResponse.json({ error: "This domain is already assigned to another application." }, { status: 409 });
    return NextResponse.json({ error: "Unable to save the domain configuration." }, { status: 500 });
  }
}
