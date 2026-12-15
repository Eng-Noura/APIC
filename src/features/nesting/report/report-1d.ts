import ExcelJS from "exceljs";
import { barStats, type Piece1D, type Result1D, type Settings1D, type Source1D } from "../nest-boost-1d/engine";
import { areaPerMeterOf, normalizeBarKind, weightPerMeterOf, type BarKind } from "./profile-weight";
import { addImageAt, addKeyValues, addTable, addTitle, pct, round, sheetName, stamp, workbookToBlob, type Cell } from "./excel-common";
import { addRawMaterialSheet, countText, split, type RawRow } from "./raw-material";

export interface Report1DInput {
  projectName?: string;
  result: Result1D;
  S: Settings1D;
  pieces: Piece1D[];
  sources: Source1D[];
  /** Optional kg/m per profile name, for profiles the built-in table doesn't know (e.g. { "HEA200": 42.3 }). */
  weightPerMeter?: Record<string, number>;
  /** profile -> surface area in m² per metre (from the Part List); flat bars are worked out from their size. */
  areaPerMeter?: Record<string, number>;
  /** PNG of one layout's bar (canvas). Optional — omitted in tests / no-DOM. */
  renderBar?: (layoutIndex: number) => { dataUrl: string; width: number; height: number } | null;
}

const m = (mm: number) => round(mm / 1000, 3); // mm -> metres

/** Per layout numbers (bars[0] is representative; all bars in a layout are identical). */
function layoutStats(result: Result1D, S: Settings1D) {
  return result.layouts.map((l, i) => {
    const b = l.bars[0];
    const L = b.length ?? b.sourceLength;
    const st = barStats(b, S);
    const partsLen = b.cuts.reduce((s, c) => s + c.piece.length, 0);
    const waste = Math.max(0, L - partsLen);
    const remnant = st.isRemnant ? st.rest : 0;
    return { no: i + 1, b, L, repeat: l.repeat, st, partsLen, waste, remnant, netScrap: Math.max(0, waste - remnant) };
  });
}

/** What to buy: one row per profile + material + stock bar length, with how it is used and which leftovers can be kept. */
export function rawRows1D(result: Result1D, S: Settings1D, weightPerMeter?: Record<string, number>, sources: Source1D[] = [], areaPerMeter?: Record<string, number>): RawRow[] {
  const by = new Map<string, { kind: BarKind; profile: string; material: string; len: number; qty: number; parts: number; reuse: number; pieces: string[]; cost: number; rem: Map<number, number> }>();
  const costById = new Map(sources.map((q) => [q.id, q.cost]));
  for (const x of layoutStats(result, S)) {
    const src = x.b.sourceLength;
    // the TYPE of the piece (flat bar / bar / hot rolled / pipe) decides how its weight and area are worked out
    const kind = normalizeBarKind(x.b.cuts[0]?.piece.partType);
    const k = `${kind}|${x.b.profile}|${x.b.material}|${src}`;
    const e: NonNullable<ReturnType<typeof by.get>> = by.get(k) ?? { kind, profile: x.b.profile || "—", material: x.b.material || "", len: Math.round(src), qty: 0, parts: 0, reuse: 0, pieces: [], cost: 0, rem: new Map() };
    e.cost += (costById.get(x.b.sourceId) ?? 0) * x.repeat;
    // a bar cut shorter than its stock length: the cut-off end is a leftover too
    const trimmed = src - x.L >= S.remnantMinLength ? src - x.L : 0;
    const keep = [trimmed, x.remnant].filter((n) => n > 0);
    e.qty += x.repeat;
    e.parts += x.partsLen * x.repeat;
    for (const n of keep) {
      e.reuse += n * x.repeat;
      for (let i = 0; i < x.repeat; i++) e.pieces.push(`L=${Math.round(n)}`);
      e.rem.set(Math.round(n), (e.rem.get(Math.round(n)) ?? 0) + x.repeat);
    }
    by.set(k, e);
  }
  return [...by.values()]
    .sort((a, b) => a.profile.localeCompare(b.profile) || a.material.localeCompare(b.material) || b.len - a.len)
    .map((e) => {
      const wpm = weightPerMeterOf(e.kind, e.profile, weightPerMeter);
      const total = e.qty * e.len;
      const apm = areaPerMeterOf(e.kind, e.profile, areaPerMeter);
      return {
        kind: "1D" as const,
        source: `${e.profile}  L=${e.len}${e.material ? ` · ${e.material}` : ""}`,
        qty: e.qty,
        buyArea: apm == null ? null : round((total / 1000) * apm, 3),
        usedArea: apm == null ? null : round((e.parts / 1000) * apm, 3),
        profile: e.profile, material: e.material, barLen: e.len,
        remnants: [...e.rem].map(([len, count]) => ({ len, count })).sort((a, b) => b.len - a.len),
        buyKg: wpm == null ? null : round((total / 1000) * wpm, 2),
        usedKg: wpm == null ? null : round((e.parts / 1000) * wpm, 2),
        ...split(e.parts, e.reuse, total),
        remain: e.pieces.length ? `${countText(e.pieces)} mm` : "",
        // the bar price typed in the tool (per bar) -> LE per kg of the bar
        costPerKg: wpm && e.cost > 0 ? e.cost / e.qty / ((e.len / 1000) * wpm) : null,
      };
    });
}

/**
 * "Data of nested bars": (1) what is bought and used per profile and bar length — weight, area, scrap and what is left over per bar;
 * (2) every leftover length that comes out of those bars, with how many bars give it.
 */
export function addNestedBarsSheet(wb: ExcelJS.Workbook, name: string, rows: RawRow[], projectName?: string): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name);
  ws.getCell(1, 1).value = "Data of nested bars";
  ws.getCell(1, 1).font = { bold: true, size: 16 };
  let r = addKeyValues(ws, 2, [["Project", projectName || "—"], ["Date", stamp()]]) + 1;
  const bars = rows.filter((x) => x.kind === "1D");
  if (!bars.length) {
    ws.getCell(r, 1).value = "No 1D nest has been run yet.";
    return ws;
  }
  const W = (n: number | null) => (n == null ? "—" : n);
  ws.getCell(r, 1).value = "1 · Bars bought and used";
  ws.getCell(r++, 1).font = { bold: true, size: 12 };
  r = addTable(
    ws, r,
    [
      { header: "Profile", width: 18 }, { header: "Material", width: 14 }, { header: "Bar length (mm)", fmt: "#,##0" }, { header: "Count", sum: true },
      { header: "Weight used (kg)", fmt: "#,##0.0" }, { header: "Weight bought (kg)", fmt: "#,##0.0" },
      { header: "Area used (m²)", fmt: "#,##0.00" }, { header: "Area bought (m²)", fmt: "#,##0.00" },
      { header: "Scrap %", fmt: "0.0" }, { header: "Remain per bar (mm)", width: 38 },
    ],
    bars.map((x) => [x.profile ?? x.source, x.material || "—", x.barLen ?? 0, x.qty, W(x.usedKg), W(x.buyKg), W(x.usedArea), W(x.buyArea), x.scrapPct, x.remnants?.length ? x.remnants.map((m) => `${m.len} ×${m.count}`).join(" · ") : "—"]),
    { label: "TOTAL" },
  );
  r += 2;
  ws.getCell(r, 1).value = "2 · Leftover lengths that can be used later (one row per length)";
  ws.getCell(r++, 1).font = { bold: true, size: 12 };
  const rem: Cell[][] = [];
  for (const x of bars) for (const m of x.remnants ?? []) rem.push([x.profile ?? x.source, x.material || "—", x.barLen ?? 0, m.count, m.len, round((m.count * m.len) / 1000, 3)]);
  r = addTable(
    ws, r,
    [
      { header: "Profile" }, { header: "Material" }, { header: "Source bar (mm)", fmt: "#,##0" }, { header: "Count (bars)", sum: true },
      { header: "Remain per bar (mm)", fmt: "#,##0" }, { header: "Total length (m)", fmt: "#,##0.000", sum: true },
    ],
    rem.length ? rem : [["—", "", 0, 0, 0, 0]],
    rem.length ? { label: "TOTAL" } : undefined,
  );
  r += 1;
  ws.getCell(r, 1).value = "Scrap % is what is thrown away; Remain is what is kept for other jobs (shorter than the minimum is counted as scrap). Count = how many bars leave that remain.";
  ws.getCell(r, 1).font = { italic: true, color: { argb: "FF64748B" } };
  return ws;
}

/** Warnings for the notes under the Raw material tables. */
export function notes1D(result: Result1D): string[] {
  return [...result.skip, ...result.problems];
}

/** Adds the 1D detail sheets (Layouts, Remnants, Cut list, Parts, images) to `wb`, names prefixed with `prefix`. The Raw material sheet is added by the caller. */
export function add1DSheets(wb: ExcelJS.Workbook, input: Report1DInput, prefix = ""): void {
  const { result, S, pieces, sources } = input;
  const nm = (n: string) => sheetName(prefix, n);
  const layouts = layoutStats(result, S);

  // ---------------------------------------------------------------- Layouts
  const wsL = wb.addWorksheet(nm("Layouts"), { views: [{ state: "frozen", ySplit: 1 }] });
  addTable(
    wsL, 1,
    [
      { header: "Layout #" }, { header: "Profile", width: 22 }, { header: "Material", width: 16 },
      { header: "Bar length (mm)", fmt: "#,##0" }, { header: "Bars (repeat)", sum: true }, { header: "Parts / bar" },
      { header: "Utilization %", fmt: "0.0" }, { header: "Reusable remnant / bar (mm)", fmt: "#,##0" }, { header: "Net scrap / bar (mm)", fmt: "#,##0" },
    ],
    layouts.map((x) => [
      x.no, x.b.profile || "—", x.b.material || "—", Math.round(x.L), x.repeat, x.st.pieces,
      pct(x.partsLen, x.L), Math.round(x.remnant), Math.round(x.netScrap),
    ]),
    { label: "TOTAL" },
  );

  // ------------------------------------------------------------- Remnants
  // One line per (source bar, remnant length): how many leftovers of that size you will have, ready to reuse.
  const remMap = new Map<string, { src: Source1D | undefined; b: (typeof layouts)[number]["b"]; len: number; qty: number; layouts: number[] }>();
  for (const x of layouts) {
    if (!(x.remnant > 0)) continue;
    const k = `${x.b.sourceId}|${Math.round(x.remnant)}`;
    const cur = remMap.get(k) ?? { src: sources.find((s) => s.id === x.b.sourceId), b: x.b, len: Math.round(x.remnant), qty: 0, layouts: [] };
    cur.qty += x.repeat;
    cur.layouts.push(x.no);
    remMap.set(k, cur);
  }
  const wsR = wb.addWorksheet(nm("Remnants"), { views: [{ state: "frozen", ySplit: 1 }] });
  addTable(
    wsR, 1,
    [
      { header: "Profile", width: 22 }, { header: "Material", width: 16 },
      { header: "Source bar (mm)", fmt: "#,##0" }, { header: "Source #" },
      { header: "Remnant length (mm)", fmt: "#,##0" }, { header: "Qty", sum: true },
      { header: "Total length (m)", fmt: "#,##0.000", sum: true }, { header: "From layout #", width: 24 },
    ],
    [...remMap.values()]
      .sort((a, c) => (a.b.profile || "").localeCompare(c.b.profile || "") || (a.b.material || "").localeCompare(c.b.material || "") || c.len - a.len)
      .map((x) => [x.b.profile || "—", x.b.material || "—", Math.round(x.b.sourceLength), x.src ? x.src.sn : null, x.len, x.qty, m(x.len * x.qty), x.layouts.join(", ")]),
    { label: "TOTAL" },
  );

  // --------------------------------------------------------------- Cut list
  const wsC = wb.addWorksheet(nm("Cut list"), { views: [{ state: "frozen", ySplit: 1 }] });
  const cutRows: Cell[][] = [];
  for (const x of layouts)
    x.b.cuts
      .slice()
      .sort((a, c) => a.pos - c.pos)
      .forEach((c) =>
        cutRows.push([x.no, x.repeat, x.b.profile || "—", x.b.material || "—", Math.round(x.L), c.piece.sn, c.piece.name, Math.round(c.piece.length), Math.round(c.pos)]),
      );
  addTable(
    wsC, 1,
    [
      { header: "Layout #" }, { header: "Bars (repeat)" }, { header: "Profile", width: 22 }, { header: "Material", width: 16 },
      { header: "Bar length (mm)", fmt: "#,##0" }, { header: "Part #" }, { header: "Part name", width: 40 },
      { header: "Cut length (mm)", fmt: "#,##0" }, { header: "Position (mm)", fmt: "#,##0" },
    ],
    cutRows,
  );

  // ------------------------------------------------------------------ Parts
  const cutCount = new Map<number, number>();
  const segCount = new Map<number, Map<number, number>>(); // split part id -> segment index -> times cut
  for (const x of layouts)
    for (const c of x.b.cuts) {
      const sg = c.piece.segment;
      if (sg) {
        const per = segCount.get(sg.parentId) ?? new Map<number, number>();
        per.set(sg.index, (per.get(sg.index) ?? 0) + x.repeat);
        segCount.set(sg.parentId, per);
      } else cutCount.set(c.piece.id, (cutCount.get(c.piece.id) ?? 0) + x.repeat);
    }
  // a split part counts as cut once all of its segments are cut: the least-cut segment decides
  const pieceTotal = new Map<number, number>();
  for (const x of layouts) for (const c of x.b.cuts) if (c.piece.segment) pieceTotal.set(c.piece.segment.parentId, c.piece.segment.total);
  for (const [pid, per] of segCount) {
    const total = pieceTotal.get(pid) ?? 0;
    let n = Infinity;
    for (let i = 1; i <= total; i++) n = Math.min(n, per.get(i) ?? 0);
    cutCount.set(pid, Number.isFinite(n) ? n : 0);
  }
  const wsP = wb.addWorksheet(nm("Parts"), { views: [{ state: "frozen", ySplit: 1 }] });
  addTable(
    wsP, 1,
    [
      { header: "Part #" }, { header: "Name", width: 40 }, { header: "Profile", width: 22 }, { header: "Material", width: 16 },
      { header: "Length (mm)", fmt: "#,##0.##" }, { header: "Required", sum: true }, { header: "Cut", sum: true },
      { header: "Not cut", sum: true }, { header: "Total cut length (m)", fmt: "#,##0.000", sum: true },
    ],
    pieces
      .filter((p) => p.qty > 0)
      .map((p) => {
        const n = cutCount.get(p.id) ?? 0;
        return [p.sn, p.name, p.profile || "—", p.material || "—", p.length, p.qty, n, Math.max(0, p.qty - n), m(n * p.length)];
      }),
    { label: "TOTAL" },
  );

  // ----------------------------------------------------------------- Images
  if (input.renderBar && layouts.length) {
    const wsI = wb.addWorksheet(nm("Layout images"));
    let lr = addTitle(wsI, 1, "Cutting layouts", 14) + 1;
    for (let i = 0; i < layouts.length; i++) {
      const x = layouts[i];
      wsI.getCell(lr, 1).value = `Layout ${x.no} — ${x.b.profile || "—"} ${x.b.material || ""} — ${Math.round(x.L)} mm bar × ${x.repeat} — ${x.st.pieces} pcs/bar — utilization ${pct(x.partsLen, x.L)}%`;
      wsI.getCell(lr, 1).font = { bold: true };
      lr++;
      const img = input.renderBar(i);
      if (img) lr = addImageAt(wb, wsI, img.dataUrl, lr, img.width, img.height);
    }
  }

}

export async function buildReport1D(input: Report1DInput): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  addRawMaterialSheet(wb, "Raw material", rawRows1D(input.result, input.S, input.weightPerMeter, input.sources, input.areaPerMeter), { projectName: input.projectName, title: "Raw material needed — 1D bars, pipes & profiles", notes: notes1D(input.result) });
  add1DSheets(wb, input);
  return workbookToBlob(wb);
}