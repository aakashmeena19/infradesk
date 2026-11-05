import { prisma } from "@/lib/prisma";

type ExternalRecord = { name: string; value: string; ttl: number };

export async function syncDomainRecords(domainName: string, records: ExternalRecord[]) {
  const domain = await prisma.dnsDomain.upsert({
    where: { name: domainName },
    create: { name: domainName, lastSyncedAt: new Date() },
    update: { lastSyncedAt: new Date() },
  });

  await prisma.$transaction([
    prisma.dnsRecord.deleteMany({ where: { domainId: domain.id, type: "A" } }),
    ...records.map((record) => prisma.dnsRecord.create({ data: { domainId: domain.id, type: "A", name: record.name, value: record.value, ttl: record.ttl } })),
  ]);
  return domain;
}

export async function getCachedDomains() {
  return prisma.dnsDomain.findMany({ select: { id: true, name: true, lastSyncedAt: true }, orderBy: { name: "asc" } });
}
