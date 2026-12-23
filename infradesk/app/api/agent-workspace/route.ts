import { NextRequest, NextResponse } from "next/server";
import { agentTokenExpiry, createAgentToken, hashAgentToken } from "@/lib/auth/agent-token";
import { agentWorkspaceFiles } from "@/lib/agent-workspace";
import { clientIp, isSameOrigin, requirePermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";

const WORKSPACE_NAME = "Codex workspace";

export async function GET() {
  const auth = await requirePermission("agent.workspace.manage");
  if (auth.response) return auth.response;
  const token = await prisma.agentToken.findFirst({
    where: { userId: auth.user.id, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, expiresAt: true, lastUsedAt: true, createdAt: true },
  });
  return NextResponse.json({ data: { workspace: token } });
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requirePermission("agent.workspace.manage");
  if (auth.response) return auth.response;
  const rawToken = createAgentToken();
  const expiresAt = agentTokenExpiry();
  const now = new Date();
  const token = await prisma.$transaction(async (tx) => {
    const previous = await tx.agentToken.updateMany({ where: { userId: auth.user.id, revokedAt: null }, data: { revokedAt: now } });
    if (previous.count) await tx.auditLog.create({ data: { actorId: auth.user.id, actorName: auth.user.name, action: "AGENT_WORKSPACE_REVOKED", description: "Replaced the previous agent workspace credential", ipAddress: clientIp(request) } });
    const created = await tx.agentToken.create({ data: { userId: auth.user.id, name: WORKSPACE_NAME, tokenHash: hashAgentToken(rawToken), expiresAt } });
    await tx.auditLog.create({ data: { actorId: auth.user.id, actorName: auth.user.name, action: "AGENT_WORKSPACE_CREATED", description: `Created agent workspace credential: ${WORKSPACE_NAME}`, ipAddress: clientIp(request) } });
    return created;
  });
  const baseUrl = request.nextUrl.origin;
  return NextResponse.json({ data: { id: token.id, expiresAt: token.expiresAt, files: agentWorkspaceFiles({ baseUrl, token: rawToken, expiresAt, administratorName: auth.user.name }) } });
}

export async function DELETE(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requirePermission("agent.workspace.manage");
  if (auth.response) return auth.response;
  const updated = await prisma.agentToken.updateMany({ where: { userId: auth.user.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (updated.count) await prisma.auditLog.create({ data: { actorId: auth.user.id, actorName: auth.user.name, action: "AGENT_WORKSPACE_REVOKED", description: "Revoked active agent workspace credential", ipAddress: clientIp(request) } });
  return NextResponse.json({ data: { revoked: updated.count } });
}
