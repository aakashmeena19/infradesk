import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { isTrustedMutation, pageParams, requireApiOwner } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const auth = await requireApiOwner(request);
  if (auth.response) return auth.response;
  const { page, pageSize, skip } = pageParams(request.nextUrl.searchParams.get("page"));
  const [total, users] = await Promise.all([prisma.user.count(), prisma.user.findMany({ select: { id: true, name: true, email: true, isActive: true, lastLoginAt: true, lastLoginIp: true, createdAt: true, updatedAt: true, role: { select: { id: true, key: true, name: true } }, createdBy: { select: { name: true, email: true } }, updatedBy: { select: { name: true, email: true } } }, orderBy: { createdAt: "desc" }, skip, take: pageSize })]);
  return NextResponse.json({ data: users, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } });
}

const createSchema = z.object({ name: z.string().trim().min(2).max(80), email: z.email(), password: z.string().min(8).max(128), roleId: z.string().min(1) });
const updateSchema = z.object({ id: z.string().min(1), name: z.string().trim().min(2).max(80).optional(), password: z.string().min(8).max(128).optional().or(z.literal("")), roleId: z.string().min(1).optional(), isActive: z.boolean().optional() });

export async function POST(request: NextRequest) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiOwner(request);
  if (auth.response) return auth.response;
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter valid administrator details." }, { status: 400 });
  const email = parsed.data.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) return NextResponse.json({ error: "An account with this email already exists." }, { status: 409 });
  const role = await prisma.role.findUnique({ where: { id: parsed.data.roleId }, select: { id: true, name: true } });
  if (!role) return NextResponse.json({ error: "Selected role was not found." }, { status: 400 });
  const user = await prisma.user.create({ data: { name: parsed.data.name, email, passwordHash: await bcrypt.hash(parsed.data.password, 12), roleId: role.id, createdById: auth.user.id, updatedById: auth.user.id }, include: { role: { select: { id: true, key: true, name: true } } } });
  await prisma.auditLog.create({ data: { actorId: auth.user.id, actorName: auth.actorName ?? auth.user.name, action: "USER_CREATED", description: `Created administrator with ${role.name} role: ${user.email}` } });
  return NextResponse.json({ data: user }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiOwner(request);
  if (auth.response) return auth.response;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid administrator update." }, { status: 400 });
  const { id, password, ...data } = parsed.data;
  const target = await prisma.user.findUnique({ where: { id }, include: { role: true } });
  if (!target) return NextResponse.json({ error: "Administrator not found." }, { status: 404 });
  const nextRole = data.roleId ? await prisma.role.findUnique({ where: { id: data.roleId } }) : target.role;
  if (!nextRole) return NextResponse.json({ error: "Selected role was not found." }, { status: 400 });
  const removesSuperAdmin = target.role.key === "SUPER_ADMIN" && (nextRole.key !== "SUPER_ADMIN" || data.isActive === false);
  if (removesSuperAdmin && await prisma.user.count({ where: { role: { key: "SUPER_ADMIN" }, isActive: true } }) <= 1) return NextResponse.json({ error: "You cannot deactivate or demote the last active Super Admin." }, { status: 409 });
  if (id === auth.user.id && removesSuperAdmin) return NextResponse.json({ error: "You cannot remove your own Super Admin access." }, { status: 409 });
  const updateData = { ...data, updatedById: auth.user.id, ...(password ? { passwordHash: await bcrypt.hash(password, 12) } : {}) };
  const user = await prisma.user.update({ where: { id }, data: updateData, include: { role: { select: { id: true, key: true, name: true } } } });
  await prisma.auditLog.create({ data: { actorId: auth.user.id, actorName: auth.actorName ?? auth.user.name, action: "USER_UPDATED", description: `Updated administrator: ${user.email}` } });
  return NextResponse.json({ data: user });
}
