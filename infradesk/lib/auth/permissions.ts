import catalogue from "./permission-catalogue.json";

export const SUPER_ADMIN_ROLE_KEY = "SUPER_ADMIN";
export const PERMISSIONS = Object.fromEntries(catalogue.map((permission) => [permission.key.replaceAll(".", "_").toUpperCase(), permission.key])) as Record<string, string>;
export type PermissionKey = (typeof catalogue)[number]["key"];

type RoleWithPermissions = { key: string; permissions?: { permission: { key: string } }[] };
type UserWithRole = { role: RoleWithPermissions };

export function isSuperAdmin(user: UserWithRole) { return user.role.key === SUPER_ADMIN_ROLE_KEY; }
export function hasPermission(user: UserWithRole, permission: string) { return isSuperAdmin(user) || Boolean(user.role.permissions?.some((link) => link.permission.key === permission)); }
export function permissionError(permission: string) { return { error: "You don't have permission to perform this action.", code: "FORBIDDEN", requiredPermission: permission }; }
export function permissionsForUser(user: UserWithRole) { return isSuperAdmin(user) ? catalogue.map((permission) => permission.key) : user.role.permissions?.map((link) => link.permission.key) ?? []; }
export function landingPathForUser(user: UserWithRole) {
  if (isSuperAdmin(user)) return "/dashboard";
  const permissions = new Set(permissionsForUser(user));
  return ([
    ["dashboard.view", "/dashboard"], ["monitoring.view", "/monitoring"], ["projects.view", "/projects"], ["dns.view", "/dns"], ["databases.view", "/mysql"], ["audit_logs.view", "/admin-logs"],
  ] as const).find(([permission]) => permissions.has(permission))?.[1] ?? "/dashboard";
}

export function isReservedRoleName(name: string) {
  const normalized = name.trim().replace(/[ _-]+/g, " ").toUpperCase();
  return normalized === "SUPER ADMIN" || normalized === "ADMIN";
}
export { catalogue as permissionCatalogue };
