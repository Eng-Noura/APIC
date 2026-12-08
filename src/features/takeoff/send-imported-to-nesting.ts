// After a sheet import (Excel / CSV) the new parts exist in the Part List only. This sends them on to the nests, so one import
// fills all three places: Part List, 2D Nesting and 1D Nesting.
//
//   1D (sections, pipes)  -> queued for the 1D tool (same as the "Send to Nesting" button)
//   2D plain rectangles   -> the nest tool needs an outline, so a one-part DXF rectangle is made from Length x Width and
//                            saved on the part (it then shows as "Ready to nest" instead of "No DXF"), then the plate is queued for the 2D tool
//   2D other shapes       -> triangle / trapezoid / cut-outs / typed area: a plain rectangle would be the wrong shape,
//                            so they are NOT guessed; they stay in the Part List and need a real DXF
//   accessories           -> never nested
//
// The queue is read by the nesting tools when they open (project-context -> nest-boost / nest-boost-1d).

import { loopsToDxf } from "@/server/calc/dxf-out";

export interface ImportedPart {
  id: string;
  description: string;
  partType: string;
  /** lengths in metres, as stored in the Part List */
  geometry: Record<string, unknown>;
  areaFormula: string | null;
}

export interface SendResult {
  to2D: number;
  to1D: number;
  /** plates that need a real DXF before they can be nested */
  needsDxf: number;
  /** rectangles whose DXF could not be saved */
  failed: number;
}

const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

/** A plate that is exactly Length x Width (no typed area, no cut-outs), so a rectangle describes it fully. Sizes in mm. */
export function plainRectangleMm(p: ImportedPart): { l: number; w: number } | null {
  if (p.partType !== "PLATE" || p.areaFormula) return null;
  const g = p.geometry;
  if (typeof g.cutoffFormula === "string" && g.cutoffFormula.trim()) return null;
  const l = Math.round(num(g.length) * 1e6) / 1e3; // m -> mm, trimmed of float noise
  const w = Math.round(num(g.width) * 1e6) / 1e3;
  return l > 0 && w > 0 ? { l, w } : null;
}

export function rectangleDxf(l: number, w: number): string {
  return loopsToDxf([[0, 0], [l, 0], [l, w], [0, w]], []);
}

async function uploadRectangle(p: ImportedPart, l: number, w: number): Promise<boolean> {
  const name = `${p.description.replace(/[^a-zA-Z0-9\-_ ]+/g, "-").trim().slice(0, 60) || "plate"}.dxf`;
  const form = new FormData();
  form.append("file", new File([rectangleDxf(l, w)], name, { type: "application/dxf" }));
  const res = await fetch(`/api/takeoff/parts/${p.id}/dxf`, { method: "POST", body: form }).catch(() => null);
  if (!res?.ok) return false;
  const body = (await res.json().catch(() => null)) as { valid?: boolean } | null;
  return body?.valid === true;
}

export async function sendImportedToNesting(
  parts: ImportedPart[],
  queueForNesting: (ids: string[], kind: "1D" | "2D") => void,
): Promise<SendResult> {
  const out: SendResult = { to2D: 0, to1D: 0, needsDxf: 0, failed: 0 };

  const ids1D = parts.filter((p) => (p.partType === "HOT_ROLLED" || p.partType === "PIPE") && num(p.geometry.length) > 0).map((p) => p.id);

  const ids2D: string[] = [];
  const plates = parts.filter((p) => p.partType === "PLATE" || p.partType === "CONE");
  const rects = plates.map((p) => ({ p, r: plainRectangleMm(p) }));
  out.needsDxf = rects.filter((x) => !x.r).length;
  const todo = rects.filter((x): x is { p: ImportedPart; r: { l: number; w: number } } => !!x.r);
  for (let i = 0; i < todo.length; i += 4) { // 4 at a time: a few hundred plates must not open a few hundred requests at once
    const done = await Promise.all(todo.slice(i, i + 4).map(async ({ p, r }) => ((await uploadRectangle(p, r.l, r.w)) ? p.id : null)));
    for (const id of done) { if (id) ids2D.push(id); else out.failed++; }
  }

  if (ids2D.length) queueForNesting(ids2D, "2D");
  if (ids1D.length) queueForNesting(ids1D, "1D");
  out.to2D = ids2D.length;
  out.to1D = ids1D.length;
  return out;
}

export function describeSend(r: SendResult): string {
  const sent = [r.to2D && `${r.to2D} plate(s) → 2D Nesting`, r.to1D && `${r.to1D} part(s) → 1D Nesting`].filter(Boolean).join(", ");
  const rest = [r.needsDxf && `${r.needsDxf} plate(s) need a DXF`, r.failed && `${r.failed} DXF(s) could not be made`].filter(Boolean).join(", ");
  return [sent && `Sent: ${sent}`, rest].filter(Boolean).join(" · ");
}
