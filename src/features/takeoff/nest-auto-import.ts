// Fills the Part List with every part of the project's saved 2D nest and 1D nest that is not in it yet (no button needed).
// Same path as the "Take parts from 2D Nesting" dialog: a one-part DXF per nest part goes through the DXF importer,
// and the plate keeps the nest part id (nestPartId) so the two-way quantity sync and duplicate protection work.

import type { TakeoffDrawingRow } from "./types";
import { isNestPartFromPartList, nestPartDescription, nestPartFileName, nestPartToDxf, parseNestParts, partListLabelSet } from "./nest-parts";

const NESTING_DRAWING = "NESTING";

export interface AutoImportResult { imported: number; failed: number; }

export async function autoImportNestParts(projectId: string, drawings: TakeoffDrawingRow[]): Promise<AutoImportResult> {
  const none = { imported: 0, failed: 0 };
  const wsRes = await fetch(`/api/nesting/workspace?kind=2D&projectId=${projectId}`).catch(() => null);
  if (!wsRes?.ok) return none;
  const ws = (await wsRes.json().catch(() => null)) as { data?: unknown } | null;

  const linked = new Set(drawings.flatMap((d) => d.parts).filter((p) => p.nestKind === "2D" && p.nestPartId !== null).map((p) => p.nestPartId));
  const target = drawings.find((d) => d.drawingNumber === NESTING_DRAWING);
  const taken = new Set((target?.parts ?? []).map((p) => `${p.description.trim().toLowerCase()}|${p.thicknessMm ?? 0}`));
  // parts that were sent TO the nest from the Part List are already in it: taking them back would duplicate every one
  const fromList = partListLabelSet(drawings);
  const missing = parseNestParts(ws?.data).filter(
    (r) => !linked.has(r.id) && !isNestPartFromPartList(r, fromList) && !taken.has(`${nestPartDescription(r).toLowerCase()}|${r.th || 0}`),
  );
  if (!missing.length) return none;

  let drawingId = target?.id;
  if (!drawingId) {
    const res = await fetch("/api/takeoff/drawings", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId, drawingNumber: NESTING_DRAWING, title: "Parts from 2D Nesting", weightFromDwg: null }),
    }).catch(() => null);
    if (!res?.ok) return { imported: 0, failed: missing.length };
    drawingId = ((await res.json()) as { id: string }).id;
  }

  let imported = 0;
  let failed = 0;
  for (const r of missing) {
    const form = new FormData();
    form.append("file", new File([nestPartToDxf(r)], nestPartFileName(r), { type: "application/dxf" }));
    form.append("items", JSON.stringify([{
      partIndex: 0, description: nestPartDescription(r), side: "EXTERNAL", qty: r.qty,
      thicknessMm: r.th > 0 ? r.th : null, paintSides: 2, material: r.material || "Steel", nestPartId: r.id,
    }]));
    const res = await fetch(`/api/takeoff/drawings/${drawingId}/import`, { method: "POST", body: form }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { results?: { ok: boolean }[] } | null;
    if (res?.ok && body?.results?.[0]?.ok) imported++; else failed++;
  }
  return { imported, failed };
}

export interface AutoImport1DResult { imported: number; failed: number; warnings: string[]; }

/**
 * The 1D counterpart: the server reads the project's saved 1D nest and turns every piece that is not in the Part List
 * yet into a Profile / Pipe part of the drawing NESTING-1D (see nest-1d-import.service.ts). Safe to call repeatedly.
 */
export async function autoImportNestPieces(projectId: string): Promise<AutoImport1DResult> {
  const none = { imported: 0, failed: 0, warnings: [] };
  const res = await fetch("/api/takeoff/nest-1d-import", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId }),
  }).catch(() => null);
  if (!res?.ok) return none;
  const body = (await res.json().catch(() => null)) as Partial<AutoImport1DResult> | null;
  return { imported: body?.imported ?? 0, failed: body?.failed ?? 0, warnings: Array.isArray(body?.warnings) ? body.warnings : [] };
}
