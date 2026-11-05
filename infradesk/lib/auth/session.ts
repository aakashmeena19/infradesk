import { cookies } from "next/headers";
import { jwtVerify, SignJWT } from "jose";
import { prisma } from "@/lib/prisma";

const SESSION_COOKIE = "infradesk_session";
const sessionDays = Number(process.env.JWT_EXPIRES_IN_DAYS ?? 7);

function jwtSecret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET must be configured with at least 32 characters.");
  return new TextEncoder().encode(value);
}

export async function createSession(userId: string) {
  if (!Number.isFinite(sessionDays) || sessionDays <= 0) throw new Error("JWT_EXPIRES_IN_DAYS must be a positive number.");
  const maxAge = Math.floor(sessionDays * 24 * 60 * 60);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${sessionDays}d`)
    .sign(jwtSecret());
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function currentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwtSecret());
    if (!payload.sub) return null;
    return await prisma.user.findFirst({
      where: { id: payload.sub, isActive: true },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    });
  } catch {
    return null;
  }
}
