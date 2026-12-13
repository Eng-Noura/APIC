import { put, del } from "@vercel/blob";
import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { parseDxf } from "@/server/calc/dxf";
import { detectShape } from "@/server/calc/dxf-shape";
import { partDxfInfo } from "@/server/calc/part-dxf";
import { logActivity, logPartEvents } from "./activity-log.service";

// The parser returns a strongly-typed { outer, holes } shape (see
// src/server/calc/dxf.ts). Prisma's Json input type wants a plain,
// structurally-untyped JSON value, so round-tripping through
// JSON.stringify/parse is the safest way to hand it a value TypeScript
// will accept — no `as` casting games, and it also guarantees the value
// really is JSON-serializable before it ever reaches the database.
function toJsonInput(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === null || value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

// Files are stored in Vercel Blob, not on local disk. Vercel's serverless
// functions run from a read-only bundle (only /tmp is writable, and /tmp
// itself doesn't persist between invocations or across instances), so
// writing to `public/uploads` — which works in local dev — throws
// ENOENT/EROFS in production. Blob gives us a real persistent file store
// with a public URL back immediately, no extra infra to manage.
async function projectOfPart(drawingId: string): Promise<string | null> {
  return (await prisma.takeoffDrawing.findUnique({ where: { id: drawingId }, select: { projectId: true } }))?.projectId ?? null;
}

export async function saveAndParseDxf(takeoffPartId: string, file: File, userId: string) {
  const part = await prisma.takeoffPart.findUnique({ where: { id: takeoffPartId } });
  if (!part) throw new Error("Takeoff part not found");

  const safeName = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_")}`;
  const bytes = Buffer.from(await file.arrayBuffer());

  const blob = await put(`dxf/${safeName}`, bytes, {
    access: "public",
    contentType: "application/dxf",
  });

  const text = bytes.toString("utf-8");
  const result = parseDxf(text);

  // If this part already had a DXF, drop the old blob so uploads don't
  // pile up forever in storage — best effort, never blocks the save.
  const previous = part.dxfFilePath;
  if (previous) {
    try {
      await del(previous);
    } catch {
      // ignore — old blob may already be gone
    }
  }

  const shape = result.valid ? detectShape(result.geometry?.outer) : null;
  const updated = await prisma.takeoffPart.update({
    where: { id: takeoffPartId },
    data: {
      dxfFileName: file.name,
      dxfFilePath: blob.url,
      dxfFileSize: file.size,
      dxfValid: result.valid,
      dxfError: result.errorMessage,
      dxfUnits: result.unitsDetected,
      dxfUnitsWarning: result.unitsWarning,
      dxfAreaSqm: result.areaSqm,
      dxfBboxWidthMm: result.bboxWidthMm,
      dxfBboxHeightMm: result.bboxHeightMm,
      dxfOuterContours: result.outerContourCount,
      dxfHoleCount: result.holeCount,
      dxfGeometry: toJsonInput(result.geometry) ?? Prisma.DbNull,
      dxfUploadedAt: new Date(),
      shapeKind: shape?.kind ?? null,
      shapeDims: toJsonInput(shape?.dims) ?? Prisma.DbNull,
    },
  });
  const dxf = partDxfInfo(updated)!;

  await logActivity({
    userId,
    action: "CREATE",
    entity: "PART_DXF",
    entityId: part.id,
    detail: `${file.name} on part ${part.description}${result.valid ? "" : " (invalid)"}`,
  });
  await logPartEvents(userId, await projectOfPart(part.drawingId), [{
    partId: part.id, action: "UPDATE", detail: `"${part.description}": DXF file ${previous ? "replaced" : "added"}: ${file.name}${result.valid ? "" : " (invalid)"}`,
  }]);

  return dxf;
}

export async function deleteDxf(takeoffPartId: string, userId: string) {
  const existing = await prisma.takeoffPart.findUnique({ where: { id: takeoffPartId }, select: { dxfFilePath: true, dxfFileName: true, description: true, drawingId: true } });
  if (!existing?.dxfFilePath) return null;
  await prisma.takeoffPart.update({
    where: { id: takeoffPartId },
    data: {
      dxfFileName: null, dxfFilePath: null, dxfFileSize: null, dxfValid: null, dxfError: null, dxfUnits: null, dxfUnitsWarning: null,
      dxfAreaSqm: null, dxfBboxWidthMm: null, dxfBboxHeightMm: null, dxfOuterContours: null, dxfHoleCount: null,
      dxfGeometry: Prisma.DbNull, dxfUploadedAt: null, shapeKind: null, shapeDims: Prisma.DbNull,
    },
  });
  // Best-effort cleanup — don't fail the request if the blob's already
  // gone (e.g. re-uploaded, or removed out of band).
  try {
    await del(existing.dxfFilePath);
  } catch {
    // ignore
  }
  await logActivity({
    userId,
    action: "DELETE",
    entity: "PART_DXF",
    entityId: takeoffPartId,
    detail: existing.dxfFileName ?? "",
  });
  await logPartEvents(userId, await projectOfPart(existing.drawingId), [{ partId: takeoffPartId, action: "UPDATE", detail: `"${existing.description}": DXF file removed: ${existing.dxfFileName}` }]);
  return existing;
}
