-- Preserve useful login history for administrators that existed before audit fields were added.
WITH "latestLogin" AS (
  SELECT DISTINCT ON ("actorId") "actorId", "createdAt", "ipAddress"
  FROM "AuditLog"
  WHERE "action" = 'LOGIN' AND "actorId" IS NOT NULL
  ORDER BY "actorId", "createdAt" DESC
)
UPDATE "User" AS "user"
SET "lastLoginAt" = "latestLogin"."createdAt",
    "lastLoginIp" = "latestLogin"."ipAddress"
FROM "latestLogin"
WHERE "latestLogin"."actorId" = "user"."id"
  AND "user"."lastLoginAt" IS NULL;
