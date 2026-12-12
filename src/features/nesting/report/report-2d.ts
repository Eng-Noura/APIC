import ExcelJS from "exceljs";
import { snText, type Group, type OptResult, type Settings } from "../nest-boost/engine";
import { addImageAt, addKeyValues, addTable, addTitle, pct, round, sheetName, stamp, workbookToBlob, type Cell } from "./excel-common";
import { addRawMaterialSheet, countText, MIN_REMAIN_MM, split, type RawRow } from "./raw-material";

/** Steel plate weight factor: kg per (m² · mm) — same constant as Part List. */
const DENSITY = 7.85;

export interface Report2DInput {
  projectName?: string;
  result: OptResult;
  S: Settings;
  /** All parts currently loaded in the tool (for required vs placed). */
  groups: Group[];
  /** Returns a PNG data URL of sheet i (canvas). Optional — omitted in tests / no-DOM. */
  renderSheet?: (index: number) => { dataUrl: string; width: number; height: number } | null;
}

interface SheetRow {
  no: number;
  material: string;
  th: number;
  W: number;
  H: number;
  parts: number;
  sheetM2: number;
  usedM2: number;
  scrapM2: number;
  sheetKg: number | null;
  usedKg: number | null;
  scrapKg: number | null;
}

const kg = (m2: number, th: number) => (th > 0 ? round(m2 * th * DENSITY, 2) : null);

export function collectSheetRows(result: OptResult, S: Settings): SheetRow[] {
  return result.sheets.map((sh, i) => {
    const W = sh.W ?? S.W;
    const H = sh.H ?? S.H;
    const sheetM2 = (W * H) / 1e6;
    const usedM2 = sh.items.reduce((s, it) => s + it.g.area, 0) / 1e6;
    const scrapM2 = Math.max(0, sheetM2 - usedM2);
    return {
      no: i + 1,
      material: sh.material || "—",
      th: sh.th,
      W: Math.round(W),
      H: Math.round(H),
      parts: sh.items.reduce((s, it) => s + (it.g.n || 1), 0),
      sheetM2: round(sheetM2),
      usedM2: round(usedM2),
      scrapM2: round(scrapM2),
      sheetKg: kg(sheetM2, sh.th),
      usedKg: kg(usedM2, sh.th),
      scrapKg: kg(scrapM2, sh.th),
    };
  });
}

/** What to buy: one row per stock sheet size + thickness, with how it is used and which leftover strips can be kept. */
export function rawRows2D(result: OptResult, S: Settings): RawRow[] {
  const by = new Map<string, { th: number; SW: number; SH: number; material: string; qty: number; used: number; reuse: number; strips: string[] }>();
  for (const sh of result.sheets) {
    const SW = Math.round(sh.stockW ?? S.W), SH = Math.round(sh.stockH ?? S.H);
    const Wc = Math.round(sh.W ?? SW), Hc = Math.round(sh.H ?? SH);
    const k = `${sh.material || ""}|${sh.th}|${SW}x${SH}`;
    const e = by.get(k) ?? { th: sh.th, SW, SH, material: sh.material || "", qty: 0, used: 0, reuse: 0, strips: [] };
    e.qty += 1;
    e.used += sh.items.reduce((t, it) => t + it.g.area, 0) / 1e6;
    // the part of the stock sheet that is not needed comes off as full-size strips (right strip, then the top strip of what is left)
    if (SW - Wc >= MIN_REMAIN_MM) { e.strips.push(`${SW - Wc}×${SH}`); e.reuse += ((SW - Wc) * SH) / 1e6; }
    if (SH - Hc >= MIN_REMAIN_MM) { e.strips.push(`${Wc}×${SH - Hc}`); e.reuse += (Wc * (SH - Hc)) / 1e6; }
    by.set(k, e);
  }
  return [...by.values()]
    .sort((a, b) => a.th - b.th || a.material.localeCompare(b.material) || b.SW * b.SH - a.SW * a.SH)
    .map((e) => {
      const stock = e.qty * ((e.SW * e.SH) / 1e6);
      const w = (m2: number) => (e.th > 0 ? round(m2 * e.th * DENSITY, 2) : null);
      return {
        kind: "2D" as const,
        source: `sheet ${e.SW}x${e.SH}${e.th ? `x${e.th}` : ""}${e.material ? ` · ${e.material}` : ""}`,
        qty: e.qty, buyArea: round(stock), usedArea: round(e.used), buyKg: w(stock), usedKg: w(e.used),
        ...split(e.used, e.reuse, stock),
        remain: e.strips.length ? `${countText(e.strips)} mm` : "",
      };
    });
}

/** "Data of nested plates": by material + thickness, then every sheet — used / scrap area and weight. */
export function addNestedPlatesSheet(wb: ExcelJS.Workbook, name: string, input: Report2DInput | null | undefined): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name);
  ws.getCell(1, 1).value = "Data of nested plates";
  ws.getCell(1, 1).font = { bold: true, size: 16 };
  let r = addKeyValues(ws, 2, [["Project", input?.projectName || "—"], ["Date", stamp()]]) + 1;
  if (!input || !input.result.sheets.length) {
    ws.getCell(r, 1).value = "No 2D nest has been run yet.";
    return ws;
  }
  const rows = collectSheetRows(input.result, input.S);
  const by = new Map<string, { material: string; th: number; n: number; parts: number; sheetM2: number; usedM2: number; scrapM2: number; usedKg: number; scrapKg: number }>();
  for (const x of rows) {
    const k = `${x.material}|${x.th}`;
    const e = by.get(k) ?? { material: x.material, th: x.th, n: 0, parts: 0, sheetM2: 0, usedM2: 0, scrapM2: 0, usedKg: 0, scrapKg: 0 };
    e.n += 1; e.parts += x.parts; e.sheetM2 += x.sheetM2; e.usedM2 += x.usedM2; e.scrapM2 += x.scrapM2; e.usedKg += x.usedKg ?? 0; e.scrapKg += x.scrapKg ?? 0;
    by.set(k, e);
  }
  const groups = [...by.values()].sort((a, b) => a.th - b.th || a.material.localeCompare(b.material));
  const T = groups.reduce((a, e) => ({ sheet: a.sheet + e.sheetM2, used: a.used + e.usedM2 }), { sheet: 0, used: 0 });
  ws.getCell(r, 1).value = "1 · By material and thickness";
  ws.getCell(r++, 1).font = { bold: true, size: 12 };
  r = addTable(
    ws, r,
    [
      { header: "Material", width: 20 }, { header: "Thickness (mm)", fmt: "0.##" }, { header: "Sheets used", sum: true }, { header: "Parts nested", sum: true },
      { header: "Used area (m²)", fmt: "#,##0.000", sum: true }, { header: "Scrap area (m²)", fmt: "#,##0.000", sum: true },
      { header: "Utilization %", fmt: "0.0" }, { header: "Used weight (kg)", fmt: "#,##0.00", sum: true }, { header: "Scrap weight (kg)", fmt: "#,##0.00", sum: true },
    ],
    groups.map((e) => [e.material || "—", e.th || null, e.n, e.parts, round(e.usedM2), round(e.scrapM2), pct(e.usedM2, e.sheetM2), round(e.usedKg, 2), round(e.scrapKg, 2)]),
    { label: "TOTAL", overrides: { 6: pct(T.used, T.sheet) } },
  );
  r += 2;
  ws.getCell(r, 1).value = "2 · Each sheet";
  ws.getCell(r++, 1).font = { bold: true, size: 12 };
  r = addTable(
    ws, r,
    [
      { header: "Sheet #" }, { header: "Material" }, { header: "Thickness (mm)", fmt: "0.##" }, { header: "Size (mm)", width: 16 }, { header: "Parts", sum: true },
      { header: "Used area (m²)", fmt: "#,##0.000", sum: true }, { header: "Scrap area (m²)", fmt: "#,##0.000", sum: true },
      { header: "Utilization %", fmt: "0.0" }, { header: "Scrap weight (kg)", fmt: "#,##0.00", sum: true },
    ],
    rows.map((x) => [x.no, x.material, x.th || null, `${x.W} × ${x.H}`, x.parts, x.usedM2, x.scrapM2, pct(x.usedM2, x.sheetM2), x.scrapKg]),
    { label: "TOTAL", overrides: { 7: pct(T.used, T.sheet) } },
  );
  r += 1;
  ws.getCell(r, 1).value = "Sizes are the sheet as cut for this nest; the raw material that has to be bought (full stock sheets and what is left of them) is in “Raw material needed”.";
  ws.getCell(r, 1).font = { italic: true, color: { argb: "FF64748B" } };
  return ws;
}

/** Parts that could not be placed + import warnings, for the notes under the Raw material tables. */
export function notes2D(result: OptResult): string[] {
  return [
    ...result.un.map((g) => `#${snText(g)} ${g.name} (${g.material || "—"}, ${g.th || "?"} mm) — ${result.manual ? "not placed on any sheet" : "could not be placed"}`),
    ...result.skip,
  ];
}

/** Adds the 2D detail sheets (Sheets, Parts, Layouts) to `wb`, names prefixed with `prefix`. The Raw material sheet is added by the caller. */
export function add2DSheets(wb: ExcelJS.Workbook, input: Report2DInput, prefix = ""): void {
  const { result, S, groups } = input;
  const nm = (n: string) => sheetName(prefix, n);
  const rows = collectSheetRows(result, S);
  const T = rows.reduce(
    (a, x) => ({ sheet: a.sheet + x.sheetM2, used: a.used + x.usedM2, scrap: a.scrap + x.scrapM2 }),
    { sheet: 0, used: 0, scrap: 0 },
  );

  // ----------------------------------------------------------------- Sheets
  const wsS = wb.addWorksheet(nm("Sheets"), { views: [{ state: "frozen", ySplit: 1 }] });
  addTable(
    wsS, 1,
    [
      { header: "Sheet #" }, { header: "Material", width: 22 }, { header: "Thickness (mm)", fmt: "0.##" },
      { header: "Size (mm)", width: 16 }, { header: "Parts", sum: true },
      { header: "Used area (m²)", fmt: "#,##0.000", sum: true }, { header: "Scrap area (m²)", fmt: "#,##0.000", sum: true },
      { header: "Utilization %", fmt: "0.0" }, { header: "Scrap weight (kg)", fmt: "#,##0.00", sum: true },
    ],
    rows.map((x) => [x.no, x.material, x.th || null, `${x.W} × ${x.H}`, x.parts, x.usedM2, x.scrapM2, pct(x.usedM2, x.sheetM2), x.scrapKg]),
    { label: "TOTAL", overrides: { 7: pct(T.used, T.sheet) } },
  );

  // ------------------------------------------------------------------ Parts
  const placed = new Map<number, number>();
  const onSheets = new Map<number, Set<number>>();
  result.sheets.forEach((sh, si) =>
    sh.items.forEach((it) => {
      const key = it.g.cid ?? it.g.id; // paired triangles count for the single-triangle part they came from
      placed.set(key, (placed.get(key) ?? 0) + (it.g.n || 1));
      onSheets.set(key, (onSheets.get(key) ?? new Set()).add(si + 1));
    }),
  );
  const wsP = wb.addWorksheet(nm("Parts"), { views: [{ state: "frozen", ySplit: 1 }] });
  const partRows: Cell[][] = groups
    // a segmented original is not nested (its pieces are, and they are listed under their own names)
    .filter((g) => g.seg?.role !== "parent" && (g.qty > 0 || placed.has(g.id)))
    .map((g) => {
      const p = placed.get(g.id) ?? 0;
      return [
        snText(g), g.name, g.material || "—", g.th || null, g.qty, p, Math.max(0, g.qty - p),
        kg((g.area / 1e6) * p, g.th), [...(onSheets.get(g.id) ?? [])].sort((a, b) => a - b).join(", "),
      ];
    });
  addTable(
    wsP, 1,
    [
      { header: "Part #" }, { header: "Name", width: 40 }, { header: "Material", width: 20 },
      { header: "Thickness (mm)", fmt: "0.##" }, { header: "Required", sum: true }, { header: "Nested", sum: true },
      { header: "Not nested", sum: true }, { header: "Nested weight (kg)", fmt: "#,##0.00", sum: true },
      { header: "On sheets", width: 18 },
    ],
    partRows,
    { label: "TOTAL" },
  );

  // ---------------------------------------------------------------- Layouts
  if (input.renderSheet && result.sheets.length) {
    const wsL = wb.addWorksheet(nm("Layouts"));
    let lr = addTitle(wsL, 1, "Sheet layouts", 14) + 1;
    for (let i = 0; i < result.sheets.length; i++) {
      const img = input.renderSheet(i);
      const x = rows[i];
      wsL.getCell(lr, 1).value = `Sheet ${x.no} — ${x.material}${x.th ? ` — ${x.th} mm` : ""} — ${x.W}×${x.H} mm — ${x.parts} parts — utilization ${pct(x.usedM2, x.sheetM2)}% — scrap ${x.scrapM2} m²${x.scrapKg != null ? ` (${x.scrapKg} kg)` : ""}`;
      wsL.getCell(lr, 1).font = { bold: true };
      lr++;
      if (img) lr = addImageAt(wb, wsL, img.dataUrl, lr, img.width, img.height);
    }
  }

}

export async function buildReport2D(input: Report2DInput): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  addRawMaterialSheet(wb, "Raw material", rawRows2D(input.result, input.S), { projectName: input.projectName, title: "Raw material needed — 2D plates", notes: notes2D(input.result) });
  add2DSheets(wb, input);
  return workbookToBlob(wb);
}
