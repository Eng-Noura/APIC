-- The person who opens a project first becomes its editor; they can let others edit with them, and everybody else just looks.
-- Purely additive: one new column and one new table.

ALTER TABLE "project_locks" ADD COLUMN IF NOT EXISTS "coEditors" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE IF NOT EXISTS "project_viewers" (
  "id"         TEXT NOT NULL,
  "projectId"  TEXT NOT NULL,
  "userId"     TEXT NOT NULL,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_viewers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "project_viewers_projectId_userId_key" ON "project_viewers"("projectId", "userId");
CREATE INDEX IF NOT EXISTS "project_viewers_projectId_lastSeenAt_idx" ON "project_viewers"("projectId", "lastSeenAt");
