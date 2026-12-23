-- Browser authentication was moved to stateless signed JWT cookies.
-- The old database-backed sessions have no remaining readers or writers.
DROP TABLE "Session";
