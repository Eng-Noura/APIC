import type { TakeoffDrawingRow } from "@/features/takeoff/types";
import { nestKindOf, nestShapeOf, plainRectangleMm } from "@/features/nesting/part-routing";
import { addFileParts, addManualPart, parseDXF, type Counters, type Group, type Pt } from "./engine";
import { UNIT_SCALE } from "./nest-helpers";

/** Turns the plates of the Part List into nest rows. `seen` and `cnt` are updated as plates are added. */
export async function collectPartListPlates(
  drawings: TakeoffDrawingRow[],
  { wanted, seen, cnt, units, groups }: { wanted: Set<string> | null; seen: Set<string>; cnt: Counters; units: string; groups: Group[] },
) {
  let gs = groups;
  let text = "";
  let ok = 0;
  const skipped: string[] = [];

  for (const d of drawings) {
    for (const part of d.parts) {
      if (wanted && !wanted.has(part.id)) continue;
      const label = `${d.drawingNumber} #${part.itemNo} ${part.description}`;
      // Only plates are nested in 2D; everything else goes to the 1D tool.
      if (nestKindOf(part.partType, part.geometry) !== "2D") {
        if (!wanted) continue; // bulk import: silently leave 1D parts to the 1D tool
        skipped.push(part.partType === "ACCESSORY"
          ? `${label}: accessories are bought-out items and are not nested`
          : `${label}: ${part.partType} is not a plate — use the 1D tool`);
        continue;
      }
      if (seen.has(part.id)) { skipped.push(`${label}: already imported`); continue; }
      // a plate that was made FROM this nest is already in it
      if (part.nestKind === "2D" && part.nestPartId !== null) { skipped.push(`${label}: it came from this nest`); continue; }
      if (part.qty <= 0) { skipped.push(`${label}: qty is 0`); continue; }
      // A curved plate (Arc) typed in the Part List has no DXF: its radius / width / angle give the real outline.
      const typed = !part.dxf?.valid ? nestShapeOf(part) : null;
      if (typed) {
        const added = addManualPart(gs, typed, { name: label, th: part.thicknessMm ?? 0, material: part.material ?? "", qty: part.qty }, cnt);
        if ("error" in added) { skipped.push(`${label}: ${added.error}`); continue; }
        // link the row to its Part List part, like every imported plate (name, thickness, material and quantity stay one thing)
        gs = added.groups.map((g) => (g.id === added.id ? { ...g, partId: part.id } : g));
        seen.add(part.id);
        ok++;
        text += `${label}: ${part.qty} pcs, ${part.material ? `${part.material}, ` : ""}${part.thicknessMm ?? "?"} mm → typed-in ${typed.kind} outline\n`;
        continue;
      }
      // A plain Length x Width plate with no DXF is nested straight from its size (mm, scale 1).
      const rect = !part.dxf?.valid ? plainRectangleMm(part) : null;
      if (!rect) {
        if (!part.dxf) { skipped.push(`${label}: no DXF`); continue; }
        if (!part.dxf.valid) { skipped.push(`${label}: DXF invalid`); continue; }
      }
      let loops: Pt[][];
      let scale: number;
      if (rect) {
        loops = [[[0, 0], [rect.l, 0], [rect.l, rect.w], [0, rect.w]]];
        scale = 1;
      } else {
        const r = await fetch(`/api/takeoff/parts/${part.id}/dxf`);
        if (!r.ok) { skipped.push(`${label}: could not read file`); continue; }
        loops = parseDXF(await r.text()).loops;
        scale = UNIT_SCALE[part.dxf?.unitsDetected ?? "mm"] ?? +units;
      }
      const added = addFileParts(gs, loops, label, scale, cnt, {
        th: part.thicknessMm ?? 0,
        material: part.material ?? "",
        qty: part.qty,
        partId: part.id, // links the row to its Part List part: name, thickness, material and quantity stay one thing
      });
      gs = added.groups;
      seen.add(part.id);
      ok++;
      const matLbl = part.material ? `${part.material}, ` : "";
      text += `${label}: ${part.qty} pcs, ${matLbl}${part.thicknessMm ?? "?"} mm → ${added.count} contour(s)\n`;
    }
  }

  return { groups: gs, text, ok, skipped };
}
