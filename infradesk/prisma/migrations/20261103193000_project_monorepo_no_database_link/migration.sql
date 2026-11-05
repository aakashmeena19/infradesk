ALTER TABLE "Project" ADD COLUMN "repositoryPath" TEXT NOT NULL DEFAULT '.';
DROP INDEX "Project_databaseId_idx";
ALTER TABLE "Project" DROP CONSTRAINT "Project_databaseId_fkey";
ALTER TABLE "Project" DROP COLUMN "databaseId";
