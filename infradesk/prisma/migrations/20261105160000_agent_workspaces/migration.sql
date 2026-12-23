-- Agent workspace tokens are opaque credentials. Only the SHA-256 digest is stored.
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AGENT_WORKSPACE_CREATED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AGENT_WORKSPACE_REVOKED';

CREATE TABLE "AgentToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "lastUsedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AgentToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AgentToken_tokenHash_key" ON "AgentToken"("tokenHash");
CREATE INDEX "AgentToken_userId_expiresAt_idx" ON "AgentToken"("userId", "expiresAt");
CREATE INDEX "AgentToken_expiresAt_idx" ON "AgentToken"("expiresAt");
ALTER TABLE "AgentToken" ADD CONSTRAINT "AgentToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
