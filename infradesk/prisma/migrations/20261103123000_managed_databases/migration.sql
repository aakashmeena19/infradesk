ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'DATABASE_CREATED';

CREATE TABLE "ManagedDatabase" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dbUser" TEXT NOT NULL,
    "host" TEXT NOT NULL,
    "port" INTEGER NOT NULL DEFAULT 3306,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ManagedDatabase_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ManagedDatabase_name_key" ON "ManagedDatabase"("name");
CREATE UNIQUE INDEX "ManagedDatabase_dbUser_key" ON "ManagedDatabase"("dbUser");
CREATE INDEX "ManagedDatabase_createdAt_idx" ON "ManagedDatabase"("createdAt");
CREATE INDEX "ManagedDatabase_createdById_idx" ON "ManagedDatabase"("createdById");

ALTER TABLE "ManagedDatabase" ADD CONSTRAINT "ManagedDatabase_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
