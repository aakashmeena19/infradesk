CREATE TYPE "ProjectRuntime" AS ENUM ('NEXTJS', 'NODE', 'VITE', 'REACT', 'PHP', 'PYTHON', 'OTHER');
CREATE TYPE "ProjectStatus" AS ENUM ('CONFIGURED');
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'PROJECT_CREATED';

CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "repositoryUrl" TEXT NOT NULL,
    "branch" TEXT NOT NULL DEFAULT 'main',
    "runtime" "ProjectRuntime" NOT NULL,
    "port" INTEGER NOT NULL,
    "domain" TEXT,
    "databaseId" TEXT,
    "status" "ProjectStatus" NOT NULL DEFAULT 'CONFIGURED',
    "lastDeployedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Project_name_key" ON "Project"("name");
CREATE UNIQUE INDEX "Project_port_key" ON "Project"("port");
CREATE UNIQUE INDEX "Project_domain_key" ON "Project"("domain");
CREATE INDEX "Project_createdAt_idx" ON "Project"("createdAt");
CREATE INDEX "Project_databaseId_idx" ON "Project"("databaseId");
CREATE INDEX "Project_createdById_idx" ON "Project"("createdById");

ALTER TABLE "Project" ADD CONSTRAINT "Project_databaseId_fkey" FOREIGN KEY ("databaseId") REFERENCES "ManagedDatabase"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Project" ADD CONSTRAINT "Project_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
