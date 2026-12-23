import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

export function hashAgentToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function createAgentToken() {
  return `idk_${crypto.randomBytes(32).toString("base64url")}`;
}

export function agentTokenExpiry() {
  const days = Number(process.env.JWT_EXPIRES_IN_DAYS ?? 7);
  if (!Number.isFinite(days) || days <= 0) throw new Error("JWT_EXPIRES_IN_DAYS must be a positive number.");
  return new Date(Date.now() + Math.floor(days * 24 * 60 * 60 * 1000));
}

export async function authenticateAgentToken(rawToken: string) {
  if (!rawToken.startsWith("idk_") || rawToken.length < 40) return null;
  const now = new Date();
  const token = await prisma.agentToken.findFirst({
    where: { tokenHash: hashAgentToken(rawToken), revokedAt: null, expiresAt: { gt: now }, user: { isActive: true } },
    include: { user: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
  });
  if (!token) return null;
  void prisma.agentToken.update({ where: { id: token.id }, data: { lastUsedAt: now } }).catch(() => {});
  return { token, user: token.user, actorName: `${token.user.name} via agent workspace` };
}
