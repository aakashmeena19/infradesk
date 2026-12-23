import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, isTrustedMutation, requireApiPermission } from "@/lib/api";
import { syncDomainRecords } from "@/lib/dns";
import { deleteARecord, getARecords, putARecord } from "@/lib/godaddy";
import { prisma } from "@/lib/prisma";

const domainSchema = z.string().trim().toLowerCase().min(3).max(253).regex(/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, "Enter a valid domain.");
const hostSchema = z.string().trim().toLowerCase().min(1).max(190).regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/, "Use a valid subdomain name.");
const ipv4Schema = z.string().trim().regex(/^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/, "Enter a valid IPv4 address.");
const writeSchema = z.object({ domain: domainSchema, name: hostSchema, value: ipv4Schema, ttl: z.coerce.number().int().min(600).max(86400).default(600) });
const deleteSchema = z.object({ domain: domainSchema, name: hostSchema });

export async function GET(request: NextRequest) {
  const auth = await requireApiPermission(request, "dns.view");
  if (auth.response) return auth.response;
  const parsed = domainSchema.safeParse(request.nextUrl.searchParams.get("domain"));
  if (!parsed.success) return NextResponse.json({ error: "Select a valid domain." }, { status: 400 });

  try {
    const records = await getARecords(parsed.data);
    await syncDomainRecords(parsed.data, records);
    return NextResponse.json({ data: records });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load DNS records." }, { status: 502 });
  }
}

export async function POST(request: NextRequest) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiPermission(request, "dns.manage");
  if (auth.response) return auth.response;
  const parsed = writeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid DNS record." }, { status: 400 });

  try {
    const previousRecords = await getARecords(parsed.data.domain);
    const previous = previousRecords.find((record) => record.name.toLowerCase() === parsed.data.name);
    await putARecord(parsed.data.domain, parsed.data.name, parsed.data.value, parsed.data.ttl);
    const records = await getARecords(parsed.data.domain);
    await syncDomainRecords(parsed.data.domain, records);
    await prisma.auditLog.create({
      data: {
        actorId: auth.user.id,
        actorName: auth.actorName ?? auth.user.name,
        action: previous ? "DNS_RECORD_UPDATED" : "DNS_RECORD_CREATED",
        description: `${previous ? "Updated" : "Created"} A record ${parsed.data.name}.${parsed.data.domain} → ${parsed.data.value}`,
        ipAddress: clientIp(request),
      },
    });
    return NextResponse.json({ data: records.find((record) => record.name.toLowerCase() === parsed.data.name) ?? { name: parsed.data.name, value: parsed.data.value, ttl: parsed.data.ttl }, updated: Boolean(previous) }, { status: previous ? 200 : 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to save DNS record." }, { status: 502 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!isTrustedMutation(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireApiPermission(request, "dns.manage");
  if (auth.response) return auth.response;
  const parsed = deleteSchema.safeParse({ domain: request.nextUrl.searchParams.get("domain"), name: request.nextUrl.searchParams.get("name") });
  if (!parsed.success) return NextResponse.json({ error: "Invalid DNS record." }, { status: 400 });

  try {
    await deleteARecord(parsed.data.domain, parsed.data.name);
    const records = await getARecords(parsed.data.domain);
    await syncDomainRecords(parsed.data.domain, records);
    await prisma.auditLog.create({
      data: {
        actorId: auth.user.id,
        actorName: auth.actorName ?? auth.user.name,
        action: "DNS_RECORD_DELETED",
        description: `Deleted A record ${parsed.data.name}.${parsed.data.domain}`,
        ipAddress: clientIp(request),
      },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to delete DNS record." }, { status: 502 });
  }
}
