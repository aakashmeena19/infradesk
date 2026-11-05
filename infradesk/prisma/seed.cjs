const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");
const permissionCatalogue = require("../lib/auth/permission-catalogue.json");

process.loadEnvFile(".env");
const prisma = new PrismaClient();

async function seedPermissions() {
  for (const permission of permissionCatalogue) {
    await prisma.permission.upsert({
      where: { key: permission.key },
      create: permission,
      update: { label: permission.label, module: permission.module },
    });
  }
  const superAdmin = await prisma.role.upsert({
    where: { key: "SUPER_ADMIN" },
    create: { id: "sys_super_admin", key: "SUPER_ADMIN", name: "Super Admin", description: "Full unrestricted access to InfraDesk.", isSystemRole: true, isImmutable: true },
    update: { name: "Super Admin", description: "Full unrestricted access to InfraDesk.", isSystemRole: true, isImmutable: true },
  });
  await prisma.role.upsert({
    where: { key: "ADMIN" },
    create: { id: "sys_admin", key: "ADMIN", name: "Admin", description: "No access until a Super Admin assigns a custom role.", isSystemRole: true },
    update: { name: "Admin", description: "No access until a Super Admin assigns a custom role.", isSystemRole: true },
  });
  const permissions = await prisma.permission.findMany({ select: { id: true } });
  await prisma.rolePermission.createMany({ data: permissions.map((permission) => ({ roleId: superAdmin.id, permissionId: permission.id })), skipDuplicates: true });
  return superAdmin;
}

async function main() {
  const { SEED_ADMIN_NAME: name, SEED_ADMIN_PASSWORD: password } = process.env;
  const email = process.env.SEED_ADMIN_EMAIL?.toLowerCase();
  if (!name || !email || !password) throw new Error("Set SEED_ADMIN_NAME, SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD before seeding.");
  const superAdmin = await seedPermissions();
  const existingUser = await prisma.user.findUnique({ where: { email } }) ?? await prisma.user.findFirst({ where: { roleId: superAdmin.id }, orderBy: { createdAt: "asc" } });
  const passwordHash = await bcrypt.hash(password, 12);
  const user = existingUser
    ? await prisma.user.update({ where: { id: existingUser.id }, data: { name, email, passwordHash, roleId: superAdmin.id, isActive: true } })
    : await prisma.user.create({ data: { name, email, passwordHash, roleId: superAdmin.id } });
  await prisma.auditLog.create({ data: { actorId: user.id, actorName: user.name, action: "USER_CREATED", description: "Super Admin account seeded" } });
  console.log(`Super Admin ${existingUser ? "updated" : "created"}: ${user.email}`);
}

main().finally(() => prisma.$disconnect());
