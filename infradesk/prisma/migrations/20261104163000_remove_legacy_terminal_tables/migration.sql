-- Interactive terminal traffic is now handled through the live agent socket.
-- These tables belonged to the retired polling terminal implementation only.
DROP TABLE IF EXISTS "TerminalOutput";
DROP TABLE IF EXISTS "TerminalCommand";
DROP TYPE IF EXISTS "TerminalCommandStatus";
