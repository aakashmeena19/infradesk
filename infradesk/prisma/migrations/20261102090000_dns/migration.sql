ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DNS_RECORD_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DNS_RECORD_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DNS_RECORD_DELETED';

CREATE TABLE "DnsDomain" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'GODADDY',
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DnsDomain_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DnsRecord" (
    "id" TEXT NOT NULL,
    "domainId" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'A',
    "name" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "ttl" INTEGER NOT NULL DEFAULT 600,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DnsRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DnsDomain_name_key" ON "DnsDomain"("name");
CREATE INDEX "DnsDomain_updatedAt_idx" ON "DnsDomain"("updatedAt");
CREATE UNIQUE INDEX "DnsRecord_domainId_type_name_key" ON "DnsRecord"("domainId", "type", "name");
CREATE INDEX "DnsRecord_domainId_updatedAt_idx" ON "DnsRecord"("domainId", "updatedAt");

ALTER TABLE "DnsRecord" ADD CONSTRAINT "DnsRecord_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "DnsDomain"("id") ON DELETE CASCADE ON UPDATE CASCADE;
