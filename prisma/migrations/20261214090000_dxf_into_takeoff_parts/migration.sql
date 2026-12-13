-- Merges the DXF record of a part (part_dxf_files) into takeoff_parts: one part = one row.
-- Existing DXF data is copied over first, then the old table is dropped.
-- shapeKind / shapeDims of the copied rows are filled by: npx tsx prisma/seed/backfill-shape-kind.ts
-- (new uploads get them automatically). The per-part "dxf" copy inside takeoff_part_trash is dropped:
-- a part restored from the Trash keeps its DXF only if it was deleted after this migration.

CREATE TYPE "PartShapeKind" AS ENUM ('CIRCLE', 'RECTANGLE', 'COMPLEX');

ALTER TABLE "takeoff_parts"
  ADD COLUMN "dxfFileName" TEXT,
  ADD COLUMN "dxfFilePath" TEXT,
  ADD COLUMN "dxfFileSize" INTEGER,
  ADD COLUMN "dxfValid" BOOLEAN,
  ADD COLUMN "dxfError" TEXT,
  ADD COLUMN "dxfUnits" TEXT,
  ADD COLUMN "dxfUnitsWarning" TEXT,
  ADD COLUMN "dxfAreaSqm" DOUBLE PRECISION,
  ADD COLUMN "dxfBboxWidthMm" DOUBLE PRECISION,
  ADD COLUMN "dxfBboxHeightMm" DOUBLE PRECISION,
  ADD COLUMN "dxfOuterContours" INTEGER,
  ADD COLUMN "dxfHoleCount" INTEGER,
  ADD COLUMN "dxfGeometry" JSONB,
  ADD COLUMN "dxfUploadedAt" TIMESTAMP(3),
  ADD COLUMN "shapeKind" "PartShapeKind",
  ADD COLUMN "shapeDims" JSONB;

UPDATE "takeoff_parts" p SET
  "dxfFileName" = d."fileName",
  "dxfFilePath" = d."filePath",
  "dxfFileSize" = d."fileSize",
  "dxfValid" = d."valid",
  "dxfError" = d."errorMessage",
  "dxfUnits" = d."unitsDetected",
  "dxfUnitsWarning" = d."unitsWarning",
  "dxfAreaSqm" = d."areaSqm",
  "dxfBboxWidthMm" = d."bboxWidthMm",
  "dxfBboxHeightMm" = d."bboxHeightMm",
  "dxfOuterContours" = d."outerContourCount",
  "dxfHoleCount" = d."holeCount",
  "dxfGeometry" = d."geometryJson",
  "dxfUploadedAt" = d."uploadedAt"
FROM "part_dxf_files" d
WHERE d."takeoffPartId" = p."id";

DROP TABLE "part_dxf_files";

ALTER TABLE "takeoff_part_trash" DROP COLUMN IF EXISTS "dxf";
