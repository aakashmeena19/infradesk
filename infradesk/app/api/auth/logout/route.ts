import { NextRequest, NextResponse } from "next/server";
import { clearSession, currentUser } from "@/lib/auth/session";
import { clientIp, isSameOrigin } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const user = await currentUser();
  if (user) await prisma.auditLog.create({ data: { actorId: user.id, actorName: user.name, action: "LOGOUT", description: "Signed out of InfraDesk", ipAddress: clientIp(request) } });
  await clearSession();
  return NextResponse.json({ ok: true });
}
