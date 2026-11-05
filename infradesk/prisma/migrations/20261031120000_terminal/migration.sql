CREATE TYPE "TerminalCommandStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED');
CREATE TABLE "TerminalCommand" (
  "id" TEXT NOT NULL,
  "command" TEXT NOT NULL,
  "status" "TerminalCommandStatus" NOT NULL DEFAULT 'QUEUED',
  "exitCode" INTEGER,
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TerminalCommand_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TerminalOutput" (
  "id" TEXT NOT NULL,
  "commandId" TEXT NOT NULL,
  "stream" TEXT NOT NULL,
  "sequence" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TerminalOutput_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TerminalOutput_commandId_sequence_key" ON "TerminalOutput"("commandId", "sequence");
CREATE INDEX "TerminalCommand_status_createdAt_idx" ON "TerminalCommand"("status", "createdAt");
CREATE INDEX "TerminalOutput_commandId_sequence_idx" ON "TerminalOutput"("commandId", "sequence");
ALTER TABLE "TerminalOutput" ADD CONSTRAINT "TerminalOutput_commandId_fkey" FOREIGN KEY ("commandId") REFERENCES "TerminalCommand"("id") ON DELETE CASCADE ON UPDATE CASCADE;
