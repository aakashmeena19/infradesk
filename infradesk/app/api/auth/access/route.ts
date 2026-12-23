import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api";
import { isSuperAdmin, permissionsForUser } from "@/lib/auth/permissions";

export async function GET(request: NextRequest) {
  const auth = await requireApiUser(request);
  if (auth.response) return auth.response;
  return NextResponse.json({ data: { isSuperAdmin: isSuperAdmin(auth.user), permissions: permissionsForUser(auth.user), role: { key: auth.user.role.key, name: auth.user.role.name } } });
}
