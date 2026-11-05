import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { currentUser } from "@/lib/auth/session";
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

export function requireAgent(request: NextRequest) {
  const expected = process.env.AGENT_SECRET;
  const received = request.headers.get("x-agent-secret");
  if (!expected || !received) return NextResponse.json({ error: "Unauthorized agent" }, { status: 401 });
  const valid = expected.length === received.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
  return valid ? null : NextResponse.json({ error: "Unauthorized agent" }, { status: 401 });
}

export async function requireUser() {
  const user = await currentUser();
  if (!user) return { user: null, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  return { user, response: null };
}

export async function requireOwner() {
  const auth = await requireUser();
  if (auth.response) return auth;
  if (!isSuperAdmin(auth.user)) return { user: auth.user, response: NextResponse.json({ error: "Only a Super Admin can perform this action.", code: "FORBIDDEN" }, { status: 403 }) };
  return auth;
}

export async function requirePermission(permission: string) {
  const auth = await requireUser();
  if (auth.response) return auth;
  if (!hasPermission(auth.user, permission)) return { user: auth.user, response: NextResponse.json(permissionError(permission), { status: 403 }) };
  return auth;
}

export function pageParams(value: string | null) {
  const page = Math.max(1, Number.parseInt(value ?? "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(5, Number.parseInt(value ?? "20", 10) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize };
}
