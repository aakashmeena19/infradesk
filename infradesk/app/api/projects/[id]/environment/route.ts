import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedMutation, requireApiPermission } from "@/lib/api";
import { encryptProjectSecret } from "@/lib/project-encryption";
import { prisma } from "@/lib/prisma";

const item = z.object({ key: z.string().trim().regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Use an environment-variable key, for example DATABASE_URL.").max(120), value: z.string().max(20_000) });
const requestSchema = z.union([item, z.object({ variables: z.array(item).min(1).max(50) })]);

async function projectExists(id: string) { return prisma.project.findUnique({ where: { id }, select: { id: true } }); }

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiPermission(request, "projects.view");
  if (auth.response) return auth.response;
  const { id } = await context.params;
  if (!await projectExists(id)) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
  const data = await prisma.projectEnvironment.findMany({ where: { projectId: id }, select: { id: true, key: true, updatedAt: true }, orderBy: { key: "asc" } });
  return NextResponse.json({ data: data.map((entry) => ({ ...entry, updatedAt: entry.updatedAt.toISOString() })) });
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiPermission(request, "projects.update");
  if (auth.response) return auth.response;
  const { id } = await context.params;
  if (!await projectExists(id)) return NextResponse.json({ error: "Project was not found." }, { status: 404 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Enter a valid environment variable." }, { status: 400 });
  try {
    const variables = "variables" in parsed.data ? parsed.data.variables : [parsed.data];
    const duplicate = new Set<string>();
    if (variables.some((variable) => duplicate.has(variable.key) || !duplicate.add(variable.key))) return NextResponse.json({ error: "Each environment-variable key must be unique." }, { status: 400 });
    await prisma.$transaction(variables.map((variable) => prisma.projectEnvironment.upsert({ where: { projectId_key: { projectId: id, key: variable.key } }, create: { projectId: id, key: variable.key, valueCiphertext: encryptProjectSecret(variable.value) }, update: { valueCiphertext: encryptProjectSecret(variable.value) } })));
    return NextResponse.json({ ok: true, count: variables.length });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save the environment variable." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiPermission(request, "projects.update");
  if (auth.response) return auth.response;
  const { id } = await context.params;
  const key = new URL(request.url).searchParams.get("key");
  if (!key) return NextResponse.json({ error: "Environment key is required." }, { status: 400 });
  await prisma.projectEnvironment.deleteMany({ where: { projectId: id, key } });
  return NextResponse.json({ ok: true });
}
