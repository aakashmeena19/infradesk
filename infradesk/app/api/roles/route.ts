import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isTrustedMutation, requireApiOwner } from "@/lib/api";
import { isReservedRoleName, SUPER_ADMIN_ROLE_KEY } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";

const nameSchema = z.string().trim().min(2).max(60).regex(/^[A-Za-z][A-Za-z0-9 _-]*$/, "Use letters, numbers, spaces, hyphens or underscores.");
const permissionKeys = z.array(z.string().regex(/^[a-z_]+\.[a-z_]+$/)).max(50);
const createSchema = z.object({ name: nameSchema, description: z.string().trim().max(240).optional().or(z.literal("")), permissionKeys });
const updateSchema = createSchema.extend({ id: z.string().min(1) });
const deleteSchema = z.object({ id: z.string().min(1) });
const include = { permissions: { include: { permission: true }, orderBy: { permission: { module: "asc" as const } } }, _count: { select: { users: true } } };
function keyFromName(name: string) { return `CUSTOM_${name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "")}`; }
function serialize(role: Awaited<ReturnType<typeof prisma.role.findFirst>> & { permissions: { permission: { key: string; label: string; module: string } }[]; _count: { users: number } }) { return { id: role.id, key: role.key, name: role.name, description: role.description, isSystemRole: role.isSystemRole, isImmutable: role.isImmutable, userCount: role._count.users, permissionKeys: role.permissions.map((link) => link.permission.key), permissions: role.permissions.map((link) => link.permission) }; }

export async function GET(request: NextRequest) {
  const auth = await requireApiOwner(request);
  if (auth.response) return auth.response;
  const [roles, permissions] = await Promise.all([prisma.role.findMany({ include, orderBy: [{ isSystemRole: "desc" }, { name: "asc" }] }), prisma.permission.findMany({ orderBy: [{ module: "asc" }, { label: "asc" }] })]);
  return NextResponse.json({ data: roles.map((role) => serialize(role)), permissions });
}

async function resolvePermissions(keys: string[]) {
  const unique = [...new Set(keys)];
  const permissions = await prisma.permission.findMany({ where: { key: { in: unique } }, select: { id: true, key: true } });
  if (permissions.length !== unique.length) return null;
  return permissions;
}

export async function POST(request: NextRequest) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiOwner(request); if (auth.response) return auth.response;
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid role." }, { status: 400 });
  const key = keyFromName(parsed.data.name);
  if (isReservedRoleName(parsed.data.name)) return NextResponse.json({ error: "This role name is reserved by the system." }, { status: 409 });
  const permissions = await resolvePermissions(parsed.data.permissionKeys);
  if (!permissions) return NextResponse.json({ error: "One or more permissions are invalid." }, { status: 400 });
  try {
    const role = await prisma.role.create({ data: { key, name: parsed.data.name, description: parsed.data.description || null, permissions: { create: permissions.map((permission) => ({ permissionId: permission.id })) } }, include });
    await prisma.auditLog.create({ data: { actorId: auth.user.id, actorName: auth.actorName ?? auth.user.name, action: "ROLE_CREATED", description: `Created role: ${role.name}` } });
    return NextResponse.json({ data: serialize(role) }, { status: 201 });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") return NextResponse.json({ error: "A role with this name already exists." }, { status: 409 });
    return NextResponse.json({ error: "Unable to create role." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiOwner(request); if (auth.response) return auth.response;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid role update." }, { status: 400 });
  const role = await prisma.role.findUnique({ where: { id: parsed.data.id } });
  if (!role) return NextResponse.json({ error: "Role was not found." }, { status: 404 });
  if (role.isImmutable || role.key === SUPER_ADMIN_ROLE_KEY) return NextResponse.json({ error: "The Super Admin role is managed by the system and cannot be changed." }, { status: 409 });
  if (isReservedRoleName(parsed.data.name)) return NextResponse.json({ error: "This role name is reserved by the system." }, { status: 409 });
  const permissions = await resolvePermissions(parsed.data.permissionKeys);
  if (!permissions) return NextResponse.json({ error: "One or more permissions are invalid." }, { status: 400 });
  try {
    const updated = await prisma.$transaction(async (transaction) => { await transaction.rolePermission.deleteMany({ where: { roleId: role.id } }); return transaction.role.update({ where: { id: role.id }, data: { name: parsed.data.name, description: parsed.data.description || null, permissions: { create: permissions.map((permission) => ({ permissionId: permission.id })) } }, include }); });
    await prisma.auditLog.create({ data: { actorId: auth.user.id, actorName: auth.actorName ?? auth.user.name, action: "ROLE_UPDATED", description: `Updated role: ${updated.name}` } });
    return NextResponse.json({ data: serialize(updated) });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") return NextResponse.json({ error: "A role with this name already exists." }, { status: 409 });
    return NextResponse.json({ error: "Unable to update role." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const parsed = deleteSchema.safeParse({ id: new URL(request.url).searchParams.get("id") });
  if (!parsed.success) return NextResponse.json({ error: "Invalid role deletion request." }, { status: 400 });
  const auth = await requireApiOwner(request); if (auth.response) return auth.response;
  const role = await prisma.role.findUnique({ where: { id: parsed.data.id }, include: { _count: { select: { users: true } } } });
  if (!role) return NextResponse.json({ error: "Role was not found." }, { status: 404 });
  if (role.isSystemRole || role.isImmutable) return NextResponse.json({ error: "System roles cannot be deleted." }, { status: 409 });
  if (role._count.users) return NextResponse.json({ error: `Move ${role._count.users} assigned administrator${role._count.users === 1 ? "" : "s"} to another role before deleting this role.` }, { status: 409 });
  await prisma.role.delete({ where: { id: role.id } });
  await prisma.auditLog.create({ data: { actorId: auth.user.id, actorName: auth.actorName ?? auth.user.name, action: "ROLE_DELETED", description: `Deleted role: ${role.name}` } });
  return NextResponse.json({ ok: true });
}
