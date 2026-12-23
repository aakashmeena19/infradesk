import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth/session";
import { authenticateAgentToken } from "@/lib/auth/agent-token";
import { hasPermission, isSuperAdmin, permissionError } from "@/lib/auth/permissions";

export function clientIp(request: NextRequest) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip") ?? null;
}

export function isSameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

export function hasBearerAgentToken(request: NextRequest) {
  return request.headers.get("authorization")?.startsWith("Bearer idk_") ?? false;
}

/** Browser mutations need same-origin CSRF protection. Agent workspaces use a
 * separate opaque bearer credential which is validated by requireApi* below. */
export function isTrustedMutation(request: NextRequest) {
  return isSameOrigin(request) || hasBearerAgentToken(request);
}

export async function requireUser() {
  const user = await currentUser();
  if (!user) return { user: null, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  return { user, response: null };
}

export async function requirePermission(permission: string) {
  const auth = await requireUser();
  if (auth.response) return auth;
  if (!hasPermission(auth.user, permission)) return { user: auth.user, response: NextResponse.json(permissionError(permission), { status: 403 }) };
  return auth;
}

/**
 * Authentication for API clients is intentionally separate from browser sessions.
 * An opaque workspace token is checked against the current user/role on every call,
 * so a disabled account or a changed role takes effect without waiting for expiry.
 */
export async function requireApiPermission(request: NextRequest, permission: string) {
  const auth = await requireApiUser(request);
  if (auth.response) return auth;
  if (!hasPermission(auth.user, permission)) return { ...auth, response: NextResponse.json(permissionError(permission), { status: 403 }) };
  return auth;
}

export async function requireApiUser(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  if (authorization?.startsWith("Bearer ")) {
    const auth = await authenticateAgentToken(authorization.slice(7));
    if (!auth) return { user: null, actorName: null, agentToken: null, response: NextResponse.json({ error: "Unauthorized agent workspace." }, { status: 401 }) };
    return { user: auth.user, actorName: auth.actorName, agentToken: auth.token, response: null };
  }
  const auth = await requireUser();
  return { ...auth, actorName: auth.user?.name ?? null, agentToken: null };
}

export async function requireApiOwner(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (auth.response) return auth;
  if (!isSuperAdmin(auth.user)) return { ...auth, response: NextResponse.json({ error: "Only a Super Admin can perform this action.", code: "FORBIDDEN" }, { status: 403 }) };
  return auth;
}

export function pageParams(value: string | null) {
  const page = Math.max(1, Number.parseInt(value ?? "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(5, Number.parseInt(value ?? "20", 10) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize };
}
