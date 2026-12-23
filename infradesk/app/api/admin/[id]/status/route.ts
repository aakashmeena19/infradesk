import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedMutation, requireApiOwner } from "@/lib/api";
import { prisma } from "@/lib/prisma";

const schema = z.object({ isActive: z.boolean() });

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiOwner(request);
  if (auth.response) return auth.response;
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid status value." }, { status: 400 });
  const { id } = await params;
  const target = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!target) return NextResponse.json({ error: "Administrator not found." }, { status: 404 });
  if (id === auth.user.id && !body.data.isActive) return NextResponse.json({ error: "You cannot deactivate your own account." }, { status: 409 });
  if (target.role.key === "SUPER_ADMIN" && !body.data.isActive && await prisma.user.count({ where: { role: { key: "SUPER_ADMIN" }, isActive: true } }) <= 1) return NextResponse.json({ error: "You cannot deactivate the last active Super Admin." }, { status: 409 });
  const user = await prisma.user.update({ where: { id }, data: { isActive: body.data.isActive, updatedById: auth.user.id } });
  await prisma.auditLog.create({ data: { actorId: auth.user.id, actorName: auth.actorName ?? auth.user.name, action: "USER_UPDATED", description: `${user.isActive ? "Activated" : "Deactivated"} administrator: ${user.email}` } });
  return NextResponse.json({ data: { id: user.id, isActive: user.isActive } });
}
