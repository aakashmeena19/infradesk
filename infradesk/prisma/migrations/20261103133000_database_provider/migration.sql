CREATE TYPE "DatabaseProvider" AS ENUM ('MYSQL', 'POSTGRESQL');

ALTER TABLE "ManagedDatabase" ADD COLUMN "provider" "DatabaseProvider" NOT NULL DEFAULT 'MYSQL';

CREATE INDEX "ManagedDatabase_provider_createdAt_idx" ON "ManagedDatabase"("provider", "createdAt");
