import { addFileParts, mergeDuplicateGroups, type Counters, type Group } from "./engine";
import type { ImportEdit, ImportPreview, ImportPreviewRow } from "./import-types";

export const unclosedWarning = (name: string, n: number) =>
  `\n⚠ ${name}: ${n} part(s) could NOT be imported — their lines don't close into a contour. Duplicate / overlapping lines and small tails past a corner are cleaned up automatically, so this is a real gap or a missing line.` +
  `\n   Fix in AutoCAD: close the gap (JOIN / PEDIT), save the DXF and import it again.\n`;

/** What adding these files would do to the parts list (nothing is changed yet, counters are copied). */
export function buildPreview(groups: Group[], counters: Counters, files: ImportPreview["files"], scale: number): ImportPreview {
  let gs = groups;
  const c = { ...counters };
  const rows: ImportPreviewRow[] = [];
  for (const { f, r } of files) {
    const before = new Map(gs.map((g) => [g.id, g.qty]));
    const added = addFileParts(gs, r.loops, f.name, scale, c, { labels: r.labels });
    for (const g of added.groups) {
      const q = before.get(g.id);
      if (q === undefined) rows.push({ g, file: f.name, status: "new", add: g.qty });
      else if (q !== g.qty) rows.push({ g, file: f.name, status: "merged", add: g.qty - q });
    }
    gs = added.groups;
  }
  return { scale, files, rows };
}

/** Puts what was typed in the review popup on the new rows; rows that now equal an existing row fold into it. */
export function applyImportEdits(groups: Group[], rows: ImportPreviewRow[], importEdits: Record<number, ImportEdit>) {
  let gs = groups;
  const edited = new Set<number>();
  gs = gs.map((g) => {
    const e = importEdits[g.id];
    if (!e || !rows.some((x) => x.status === "new" && x.g.id === g.id)) return g;
    const th = e.th.trim() === "" ? g.th : Math.max(0, Number(e.th.replace(",", ".")) || 0);
    const qty = e.qty.trim() === "" ? g.qty : Math.max(1, Math.round(Number(e.qty) || 1));
    const material = e.material.trim();
    if (th === g.th && qty === g.qty && material === g.material) return g;
    edited.add(g.id);
    return { ...g, th, qty, material };
  });
  if (!edited.size) return { groups: gs, edited: 0, merged: new Map<number, number>() };
  const m = mergeDuplicateGroups(gs, edited);
  return { groups: m.groups, edited: edited.size, merged: m.merged };
}
