// After a sheet import (Excel / CSV) the new parts exist in the Part List only. This sends them on to the nests, so one import
// fills all three places: Part List, 2D Nesting and 1D Nesting.
//
//   1D (sections, pipes)  -> queued for the 1D tool (same as the "Send to Nesting" button)
//   2D plain rectangles   -> queued for the 2D tool as they are: the nest tool builds the outline from Length x Width,
//                            so no DXF is needed
//   2D arcs               -> queued too: the typed-in radius / width / angle (geometry.nestShape) gives the real outline
//   2D other shapes       -> triangle / trapezoid / cut-outs / typed area: a plain rectangle would be the wrong shape,
//                            so they are NOT guessed; they stay in the Part List and need a real DXF
//   accessories           -> never nested
//
// The queue is read by the nesting tools when they open (project-context -> nest-boost / nest-boost-1d).

import { nestShapeOf, plainRectangleMm } from "@/features/nesting/part-routing";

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
}

const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

export { plainRectangleMm };

export async function sendImportedToNesting(
  parts: ImportedPart[],
  queueForNesting: (ids: string[], kind: "1D" | "2D") => void,
): Promise<SendResult> {
  const ids1D = parts.filter((p) => (p.partType === "HOT_ROLLED" || p.partType === "PIPE") && num(p.geometry.length) > 0).map((p) => p.id);
  const plates = parts.filter((p) => p.partType === "PLATE");
  const ids2D = plates.filter((p) => plainRectangleMm(p) || nestShapeOf(p)).map((p) => p.id);

  if (ids2D.length) queueForNesting(ids2D, "2D");
  if (ids1D.length) queueForNesting(ids1D, "1D");
  return { to2D: ids2D.length, to1D: ids1D.length, needsDxf: plates.length - ids2D.length };
}

export function describeSend(r: SendResult): string {
  const sent = [r.to2D && `${r.to2D} plate(s) → 2D Nesting`, r.to1D && `${r.to1D} part(s) → 1D Nesting`].filter(Boolean).join(", ");
  const rest = r.needsDxf ? `${r.needsDxf} plate(s) need a DXF` : "";
  return [sent && `Sent: ${sent}`, rest].filter(Boolean).join(" · ");
}
