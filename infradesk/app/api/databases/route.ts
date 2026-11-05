import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const providerSchema = z.enum(["MYSQL", "POSTGRESQL"]);

export async function GET(request: Request) {
  const auth = await requirePermission("databases.view");
  if (auth.response) return auth.response;
  const requestedProvider = new URL(request.url).searchParams.get("provider");
  const provider = requestedProvider ? providerSchema.safeParse(requestedProvider) : null;
  if (requestedProvider && !provider?.success) return NextResponse.json({ error: "Invalid database provider." }, { status: 400 });
  const data = await prisma.managedDatabase.findMany({
    where: provider?.success ? { provider: provider.data } : undefined,
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, dbUser: true, host: true, port: true, createdAt: true, createdBy: { select: { name: true } } },
  });
  return NextResponse.json({ data: data.map((database) => ({ ...database, createdAt: database.createdAt.toISOString(), createdBy: database.createdBy.name })) });
}
