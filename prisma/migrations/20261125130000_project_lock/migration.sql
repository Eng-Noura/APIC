-- One person edits a project's Part List and nests at a time. Purely additive: one new table.

CREATE TABLE IF NOT EXISTS "project_locks" (
  "id"          TEXT NOT NULL,
  "projectId"   TEXT NOT NULL,
  "userId"      TEXT NOT NULL,
  "acquiredAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastBeatAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastWriteAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "project_locks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "project_locks_projectId_key" ON "project_locks"("projectId");

DO $$ BEGIN
  ALTER TABLE "project_locks"
    ADD CONSTRAINT "project_locks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
