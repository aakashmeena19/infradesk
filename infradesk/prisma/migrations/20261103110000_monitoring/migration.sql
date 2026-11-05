CREATE TABLE "ServerHeartbeat" (
    "id" TEXT NOT NULL,
    "hostname" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "release" TEXT NOT NULL,
    "architecture" TEXT NOT NULL,
    "workingDirectory" TEXT NOT NULL,
    "cpuCores" INTEGER NOT NULL,
    "uptimeSeconds" INTEGER NOT NULL,
    "isOnline" BOOLEAN NOT NULL DEFAULT false,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ServerHeartbeat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ServerMetric" (
    "id" TEXT NOT NULL,
    "cpuPercent" DOUBLE PRECISION NOT NULL,
    "ramTotalBytes" BIGINT NOT NULL,
    "ramUsedBytes" BIGINT NOT NULL,
    "diskTotalBytes" BIGINT,
    "diskUsedBytes" BIGINT,
    "diskFreeBytes" BIGINT,
    "uptimeSeconds" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServerMetric_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ServerMetric_createdAt_idx" ON "ServerMetric"("createdAt");
