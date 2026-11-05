CREATE TYPE "SslStatus" AS ENUM ('NOT_CONFIGURED', 'ISSUING', 'ACTIVE', 'FAILED');

ALTER TABLE "Project"
  ADD COLUMN "sslStatus" "SslStatus" NOT NULL DEFAULT 'NOT_CONFIGURED',
  ADD COLUMN "sslError" TEXT,
  ADD COLUMN "sslIssuedAt" TIMESTAMP(3);

CREATE TABLE "ProjectEnvironment" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "valueCiphertext" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProjectEnvironment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProjectEnvironment_projectId_key_key" ON "ProjectEnvironment"("projectId", "key");
CREATE INDEX "ProjectEnvironment_projectId_idx" ON "ProjectEnvironment"("projectId");
ALTER TABLE "ProjectEnvironment" ADD CONSTRAINT "ProjectEnvironment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
