CREATE TYPE "DomainDeploymentStatus" AS ENUM ('NOT_DEPLOYED', 'DEPLOYING', 'LIVE', 'FAILED');

ALTER TABLE "Project"
  ADD COLUMN "domainStatus" "DomainDeploymentStatus" NOT NULL DEFAULT 'NOT_DEPLOYED',
  ADD COLUMN "domainError" TEXT,
  ADD COLUMN "domainDeployedAt" TIMESTAMP(3);

CREATE INDEX "Project_domainStatus_idx" ON "Project"("domainStatus");
