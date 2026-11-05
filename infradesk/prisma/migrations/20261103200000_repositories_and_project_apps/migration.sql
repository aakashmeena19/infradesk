CREATE TABLE "Repository" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "repositoryUrl" TEXT NOT NULL,
  "branch" TEXT NOT NULL DEFAULT 'main',
  "repositoryTokenCiphertext" TEXT,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Repository_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Repository_name_key" ON "Repository"("name");
CREATE INDEX "Repository_createdById_idx" ON "Repository"("createdById");
CREATE INDEX "Repository_createdAt_idx" ON "Repository"("createdAt");

INSERT INTO "Repository" ("id", "name", "repositoryUrl", "branch", "repositoryTokenCiphertext", "createdById", "createdAt", "updatedAt")
SELECT "id", "name", "repositoryUrl", "branch", "repositoryTokenCiphertext", "createdById", "createdAt", "updatedAt" FROM "Project";

ALTER TABLE "Project" ADD COLUMN "repositoryId" TEXT;
UPDATE "Project" SET "repositoryId" = "id";
ALTER TABLE "Project" ALTER COLUMN "repositoryId" SET NOT NULL;
ALTER TABLE "Project" ADD CONSTRAINT "Project_repositoryId_fkey" FOREIGN KEY ("repositoryId") REFERENCES "Repository"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "Project_repositoryId_idx" ON "Project"("repositoryId");

ALTER TABLE "Repository" ADD CONSTRAINT "Repository_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Project" DROP COLUMN "repositoryUrl", DROP COLUMN "repositoryTokenCiphertext", DROP COLUMN "branch";
