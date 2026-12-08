-- Hot-rolled sections the company added to the section library (name + weight per metre).
-- Purely additive: one new table.

CREATE TABLE IF NOT EXISTS "steel_sections" (
  "id"                TEXT NOT NULL,
  "name"              TEXT NOT NULL,
  "nameKey"           TEXT NOT NULL,
  "weightPerMeter"    DOUBLE PRECISION NOT NULL,
  "paintAreaPerMeter" DOUBLE PRECISION,
  "createdById"       TEXT,
  "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"         TIMESTAMP(3) NOT NULL,
  CONSTRAINT "steel_sections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "steel_sections_nameKey_key" ON "steel_sections"("nameKey");
