import { NextResponse } from "next/server";
import { getDomains } from "@/lib/godaddy";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api";

export async function GET() {
  const auth = await requirePermission("dns.view");
  if (auth.response) return auth.response;

  try {
    const domains = await getDomains();
    await prisma.$transaction(domains.map((name) => prisma.dnsDomain.upsert({
      where: { name },
      create: { name },
      update: {},
    })));
    return NextResponse.json({ data: domains });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load GoDaddy domains." }, { status: 502 });
  }
}
