import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api";
import { isSuperAdmin, permissionsForUser } from "@/lib/auth/permissions";

export async function GET(request: NextRequest) {
  // A valid workspace must always be able to inspect its own current access,
  // even if the administrator later loses permission to create replacements.
  const auth = await requireApiUser(request);
  if (auth.response) return auth.response;
  return NextResponse.json({ data: { user: { id: auth.user.id, name: auth.user.name, email: auth.user.email }, isSuperAdmin: isSuperAdmin(auth.user), permissions: permissionsForUser(auth.user), actorName: auth.actorName } });
}
