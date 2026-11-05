import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { createSession } from "@/lib/auth/session";
import { clientIp, isSameOrigin } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { clearLoginRateLimit, loginRateLimit } from "@/lib/rate-limit";
import { landingPathForUser } from "@/lib/auth/permissions";

const bodySchema = z.object({ email: z.email(), password: z.string().min(8).max(128) });

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });
  const rateKey = `${clientIp(request) ?? "unknown"}:${parsed.data.email.toLowerCase()}`;
  const limit = loginRateLimit(rateKey);
  if (!limit.allowed) return NextResponse.json({ error: "Too many sign-in attempts. Try again later." }, { status: 429, headers: { "Retry-After": String(limit.retryAfter) } });
  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email.toLowerCase() },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });
  if (!user || !user.isActive || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  clearLoginRateLimit(rateKey);
  await createSession(user.id);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), lastLoginIp: clientIp(request) } });
  await prisma.auditLog.create({ data: { actorId: user.id, actorName: user.name, action: "LOGIN", description: "Signed in to InfraDesk", ipAddress: clientIp(request) } });
  return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role.name }, redirectTo: landingPathForUser(user) });
}
