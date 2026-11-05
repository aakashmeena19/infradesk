-- Repository identity is now GitHub owner + repository slug instead of a display name.
ALTER TABLE "Repository"
  ADD COLUMN "githubOwner" TEXT,
  ADD COLUMN "repositorySlug" TEXT,
  ADD COLUMN "localPath" TEXT;

UPDATE "Repository"
SET
  "githubOwner" = regexp_replace(lower(COALESCE(NULLIF(split_part(regexp_replace("repositoryUrl", '^https?://github\\.com/', ''), '/', 1), ''), 'legacy')), '[^a-z0-9-]+', '-', 'g'),
  "repositorySlug" = regexp_replace(lower(COALESCE(NULLIF(regexp_replace(split_part(regexp_replace("repositoryUrl", '^https?://github\\.com/', ''), '/', 2), '\\.git$', ''), ''), "name")), '[^a-z0-9._-]+', '-', 'g');

-- Preserve any old duplicate imports without overwriting files or application records.
WITH duplicates AS (
  SELECT "id", row_number() OVER (PARTITION BY "githubOwner", "repositorySlug" ORDER BY "createdAt", "id") AS position
  FROM "Repository"
)
UPDATE "Repository" repository
SET "repositorySlug" = repository."repositorySlug" || '--legacy-' || left(repository."id", 8)
FROM duplicates
WHERE repository."id" = duplicates."id" AND duplicates.position > 1;

UPDATE "Repository"
SET "localPath" = "githubOwner" || '/' || "repositorySlug";

ALTER TABLE "Repository"
  ALTER COLUMN "githubOwner" SET NOT NULL,
  ALTER COLUMN "repositorySlug" SET NOT NULL,
  ALTER COLUMN "localPath" SET NOT NULL;

DROP INDEX IF EXISTS "Repository_name_key";
CREATE UNIQUE INDEX "Repository_githubOwner_repositorySlug_key" ON "Repository"("githubOwner", "repositorySlug");
CREATE UNIQUE INDEX "Repository_localPath_key" ON "Repository"("localPath");
