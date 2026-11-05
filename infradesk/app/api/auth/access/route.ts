import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { isSuperAdmin, permissionsForUser } from "@/lib/auth/permissions";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  return NextResponse.json({ data: { isSuperAdmin: isSuperAdmin(auth.user), permissions: permissionsForUser(auth.user), role: { key: auth.user.role.key, name: auth.user.role.name } } });
}
