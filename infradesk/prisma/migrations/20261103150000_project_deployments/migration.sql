CREATE TYPE "ProjectDeploymentStatus" AS ENUM ('RUNNING', 'SUCCESS', 'FAILED');
CREATE TABLE "ProjectDeployment" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "status" "ProjectDeploymentStatus" NOT NULL DEFAULT 'RUNNING',
    "output" TEXT NOT NULL DEFAULT '',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "ProjectDeployment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProjectDeployment_projectId_startedAt_idx" ON "ProjectDeployment"("projectId", "startedAt");
ALTER TABLE "ProjectDeployment" ADD CONSTRAINT "ProjectDeployment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
