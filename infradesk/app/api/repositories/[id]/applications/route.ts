import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedMutation, requireApiPermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  repositoryPath: z.string().trim().min(1).max(300),
  runtime: z.enum(["NEXTJS", "NODE", "VITE", "REACT", "PYTHON"]),
  port: z.union([z.coerce.number().int().min(1024).max(65535), z.literal("")]).optional(),
});

function displayName(repositoryName: string, repositoryPath: string) {
  if (repositoryPath === ".") return repositoryName;
  const folder = repositoryPath.split("/").at(-1) ?? "app";
  return `${repositoryName} · ${folder}`.slice(0, 80);
}

async function uniqueAppName(base: string) {
  let name = base;
  let suffix = 2;
  while (await prisma.project.findUnique({ where: { name }, select: { id: true } })) {
    const postfix = ` (${suffix++})`;
    name = `${base.slice(0, 80 - postfix.length)}${postfix}`;
  }
  return name;
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiPermission(request, "projects.create");
  if (auth.response) return auth.response;

  const { id: repositoryId } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter valid app details." }, { status: 400 });

  const repositoryPath = parsed.data.repositoryPath.replaceAll("\\", "/").replace(/^\.\//, "");
  if (repositoryPath !== "." && !/^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/.test(repositoryPath)) return NextResponse.json({ error: "Invalid repository folder." }, { status: 400 });
  const port = parsed.data.port === "" || parsed.data.port === undefined ? null : parsed.data.port;
  if (!["VITE", "REACT"].includes(parsed.data.runtime) && port === null) return NextResponse.json({ error: "A server port is required." }, { status: 400 });

  const repository = await prisma.repository.findUnique({ where: { id: repositoryId }, select: { id: true, name: true } });
  if (!repository) return NextResponse.json({ error: "Repository was not found." }, { status: 404 });

  const existing = await prisma.project.findFirst({ where: { repositoryId, repositoryPath }, select: { id: true } });
  if (existing) return NextResponse.json({ data: { id: existing.id, existed: true } });

  try {
    const name = await uniqueAppName(displayName(repository.name, repositoryPath));
    const project = await prisma.project.create({ data: { repositoryId, name, repositoryPath, runtime: parsed.data.runtime, port, createdById: auth.user.id } });
    return NextResponse.json({ data: { id: project.id } }, { status: 201 });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") return NextResponse.json({ error: "The selected server port is already in use." }, { status: 409 });
    return NextResponse.json({ error: "Unable to create app." }, { status: 500 });
  }
}
