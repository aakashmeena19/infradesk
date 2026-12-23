import { NextRequest, NextResponse } from "next/server";
import { requireApiPermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const auth = await requireApiPermission(request, "projects.view"); if (auth.response) return auth.response;
  const requestedOwner = request.nextUrl.searchParams.get("owner")?.trim().toLowerCase();
  const data = await prisma.repository.findMany({ where: requestedOwner ? { githubOwner: requestedOwner } : undefined, orderBy: [{ githubOwner: "asc" }, { repositorySlug: "asc" }], include: { applications: { select: { id: true, name: true, repositoryPath: true, runtime: true, port: true } } } });
  return NextResponse.json({ data: data.map((repository) => ({ ...repository, repositoryTokenCiphertext: undefined, hasToken: Boolean(repository.repositoryTokenCiphertext), createdAt: repository.createdAt.toISOString(), updatedAt: repository.updatedAt.toISOString() })) });
}
