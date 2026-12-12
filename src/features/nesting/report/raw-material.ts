import type ExcelJS from "exceljs";
import { addKeyValues, addTable, pct, round, stamp } from "./excel-common";

/** Steel plate weight factor: kg per (m² · mm). */
export const STEEL_DENSITY = 7.85;
/** A leftover strip must be at least this wide/long (mm) to count as "can be used later"; anything smaller is scrap. */
export const MIN_REMAIN_MM = 100;

/** One source (stock sheet size + thickness, or stock bar length) of the raw material that has to be bought. */
export interface RawRow {
  kind: "2D" | "1D";
  /** "sheet 6000x1500x6" / "HEB 160  L=12000". */
  source: string;
  /** Sheets / bars to buy. */
  qty: number;
  /** m² — null when not known (1D profiles). */
  buyArea: number | null;
  usedArea: number | null;
  /** kg — null when not known (no thickness / no kg per metre). */
  buyKg: number | null;
  usedKg: number | null;
  /** Share (0–100) of the bought material that ends up in parts / as reusable leftovers / lost. Utilization + reusable + scrap = 100. */
  utilPct: number;
  reusePct: number;
  scrapPct: number;
  /** Leftovers worth keeping, e.g. "950 ×2; 5965 mm". Empty = none. */
  remain: string;
  /** 1D only: profile / material / stock bar length (mm) of this source, and the distinct leftover lengths kept from its bars. */
  profile?: string;
  material?: string;
  barLen?: number;
  remnants?: { len: number; count: number }[];
  /** LE per kg when the price is known from the nest itself (1D bar cost); otherwise the plate / section cost per ton assumption is used. */
  costPerKg?: number | null;
}

/** "950 ×2; 5965" from a list of sizes (already formatted as text). */
export function countText(items: string[]): string {
  const m = new Map<string, number>();
  for (const x of items) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join("; ");
}

const ACC = '_(* #,##0.00_);_(* \\(#,##0.00\\);_(* "-"??_);_(@_)';
const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const PEACH = "FFFBE5D6";
const HEAD = ["Item", "Used Area m2", "Used Weight", "Cost /kg", "Buy QTY", "Buy Area", "buy Weight", "Primary Scrap", "Cost Used (LE)", "% Used Later", "Weight Scrap used later", "Used Later Price", "Used later Cost", "used later price", "Scrap Weight", "Selled Scrap Cost", "Selled Scrap price", "scrap value", "Value Used", "Buy Cost (LE)", "Actual Scrap"];
/** Header fill per column of the cost table (same colours as the original sheet). */
const HEAD_FILL: Record<number, string> = { 2: "FFFF0000", 3: "FFFF0000", 7: "FFFF0000", 9: "FFFF0000", 13: "FFFFFF00", 14: "FF92D050", 16: "FFFFFF00", 17: "FF92D050", 18: "FFDC3939", 20: "FFFF0000", 21: "FFFF0000" };
const WIDTHS = [30, 15, 15, 12, 14, 12, 13, 13, 17, 10, 14, 12, 16, 14, 13, 15, 13, 16, 17, 17, 13];

/** The cost-table numbers of one source (the same maths as the formulas in the "Scrap & cost" sheet). */
function calcCostRow(x: RawRow, plateTon: number, sectionTon: number, sell: number) {
  const B = x.usedArea ?? 0, C = x.usedKg ?? 0, G = x.buyKg ?? 0;
  const D = x.costPerKg || (x.kind === "2D" ? plateTon : sectionTon) / 1000;
  const prim = G - C;
  const J = prim > 0 ? Math.min(1, Math.max(0, ((x.reusePct / 100) * G) / prim)) : 0;
  const K = prim * J, L = D, I = C * D, M = K * D, N = K * L, O = G - C - K, P = O * D, Q = O * sell, R = P - Q + (M - N), S = I + Q + N, T = D * G;
  return { B, C, D, G, J, K, L, I, M, N, O, P, Q, R, S, T };
}

/** Where the TOTAL row of the "Scrap & cost" sheet is, for formulas on other sheets. */
export const costTotalRow = (n: number) => 6 + n;

export interface AccessoryRow {
  item: string;
  material: string;
  unit: string;
  qty: number;
  kg: number;
}

export interface RawMaterialOptions {
  projectName?: string;
  title?: string;
  /** Defaults in LE per ton — editable in the sheet (yellow cells). */
  plateCostPerTon?: number;
  sectionCostPerTon?: number;
  /** LE per kg the scrap is sold for. */
  scrapSellPerKg?: number;
  /** Not-nested lines and other warnings, listed under the tables. */
  notes?: string[];
  /** Bought-out items of the Part List, listed on the Overview. */
  accessories?: AccessoryRow[];
}

/**
 * The first sheet of every report: (1) a short table — what to buy, how well it is used, what can be reused;
 * (2) the scrap & cost analysis table, filled from the nest, with live formulas (yellow / blue cells are yours to change).
 */
export function addRawMaterialSheet(wb: ExcelJS.Workbook, name: string, rows: RawRow[], opt: RawMaterialOptions = {}, mode: "both" | "needed" | "cost" = "both"): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name, { views: [{ showGridLines: false }] });
  WIDTHS.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  if (mode === "both") ws.getColumn(5).width = 44; // "Remain can be used later" sits above the Buy QTY column

  let r = 1;
  if (mode !== "cost") {
    ws.getCell(1, 1).value = opt.title ?? "Raw material needed";
    ws.getCell(1, 1).font = { bold: true, size: 16 };
    r = addKeyValues(ws, 2, [["Project", opt.projectName || "—"], ["Date", stamp()]]) + 1;
  }

  // ---------------------------------------------------------------- short table
  if (mode === "needed") {
    const kgs = (n: number | null) => (n == null ? null : n);
    const heading = (text: string) => {
      ws.getCell(r, 1).value = text;
      ws.getCell(r, 1).font = { bold: true, size: 12 };
      r += 1;
    };
    heading("1 · Raw material to buy (plates and bars)");
    r = addTable(
      ws, r,
      [
        { header: "Source", width: 34 }, { header: "Type" }, { header: "Qty" },
        { header: "Bought (kg)", fmt: "#,##0.0" }, { header: "Used (kg)", fmt: "#,##0.0" },
        { header: "Bought area (m²)", fmt: "#,##0.00" }, { header: "Used area (m²)", fmt: "#,##0.00" },
        { header: "Utilization %", fmt: "0.0" }, { header: "Scrap %", fmt: "0.0" },
        { header: "Remain can be used later", width: 46 },
      ],
      rows.map((x) => [x.source, x.kind, x.qty, kgs(x.buyKg), kgs(x.usedKg), x.buyArea, x.usedArea, x.utilPct, x.scrapPct, x.remain ? `${x.remain}  (${x.reusePct}%)` : "—"]),
      { label: "TOTAL", overrides: {} },
    );
    const t = rows.reduce((a, x) => ({ b: a.b + (x.buyKg ?? 0), u: a.u + (x.usedKg ?? 0) }), { b: 0, u: 0 });
    if (rows.length) {
      const tr = ws.getRow(r - 2); // the TOTAL row (addTable returns the row after the blank one below it)
      tr.getCell(4).value = round(t.b, 1);
      tr.getCell(5).value = round(t.u, 1);
      tr.getCell(3).value = rows.reduce((a, x) => a + x.qty, 0);
      tr.getCell(8).value = t.b > 0 ? round((100 * t.u) / t.b, 1) : 0;
      for (let c = 3; c <= 5; c++) tr.getCell(c).numFmt = c === 3 ? "0" : "#,##0.0";
      tr.getCell(8).numFmt = "0.0";
    }
    r += 1;

    // ---- 2 · accessories: bought, never nested
    heading("2 · Accessories (bought, not nested)");
    const acc = opt.accessories ?? [];
    if (acc.length) {
      r = addTable(
        ws, r,
        [{ header: "Item" }, { header: "Standard / material" }, { header: "Unit" }, { header: "Qty", fmt: "#,##0", sum: true }, { header: "Weight (kg)", fmt: "#,##0.0", sum: true }],
        acc.map((a) => [a.item, a.material || "—", a.unit || "pcs", a.qty, a.kg > 0 ? round(a.kg, 1) : null]),
        { label: "TOTAL" },
      );
    } else {
      ws.getCell(r++, 1).value = "No accessories in the Part List.";
    }
    r += 1;

    // ---- 3 · scrap: primary, and what is really lost after reusing and selling (live links to the Scrap & cost sheet)
    heading("3 · Scrap — primary, and after reusing and selling what is left");
    if (rows.length) {
      const plateTon = opt.plateCostPerTon ?? 50000, sectionTon = opt.sectionCostPerTon ?? 55000, sell = opt.scrapSellPerKg ?? 15;
      const sum = { C: 0, G: 0, I: 0, K: 0, M: 0, O: 0, Q: 0, S: 0, T: 0 };
      for (const x of rows) {
        const v = calcCostRow(x, plateTon, sectionTon, sell);
        for (const k of Object.keys(sum) as (keyof typeof sum)[]) sum[k] += v[k];
      }
      const T = costTotalRow(rows.length);
      const c = (col: string) => `'Scrap & cost'!${col}${T}`;
      const frac = (a: number, b: number) => (b > 0 ? a / b : 0);
      type Line = [string, [string, number] | null, [string, number] | null, [string, number] | null];
      const lines: Line[] = [
        ["Bought", [c("G"), sum.G], [`IF(${c("G")}=0,0,1)`, sum.G > 0 ? 1 : 0], [c("T"), sum.T]],
        ["Used in parts", [c("C"), sum.C], [`IF(${c("G")}=0,0,${c("C")}/${c("G")})`, frac(sum.C, sum.G)], [c("I"), sum.I]],
        ["Primary scrap (bought − used)", [`${c("G")}-${c("C")}`, sum.G - sum.C], [c("H"), sum.G > 0 ? 1 - sum.C / sum.G : 0], [`${c("T")}-${c("I")}`, sum.T - sum.I]],
        ["Kept to use later (offcuts reused)", [c("K"), sum.K], [`IF(${c("G")}=0,0,${c("K")}/${c("G")})`, frac(sum.K, sum.G)], [c("M"), sum.M]],
        ["Sold as scrap (what is left)", [c("O"), sum.O], [`IF(${c("G")}=0,0,${c("O")}/${c("G")})`, frac(sum.O, sum.G)], [c("Q"), sum.Q]],
        ["Actual scrap (after reuse and sale)", null, [c("U"), sum.T > 0 ? 1 - sum.S / sum.T : 0], [`${c("T")}-${c("S")}`, sum.T - sum.S]],
      ];
      const head0 = r;
      r = addTable(
        ws, r,
        [{ header: "" }, { header: "Weight (kg)", fmt: "#,##0.0" }, { header: "% of bought", fmt: "0.0%" }, { header: "Value (LE)", fmt: "#,##0" }],
        lines.map((l) => [l[0], l[1] ? round(l[1][1], 1) : null, l[2] ? l[2][1] : null, l[3] ? l[3][1] : null]),
      );
      lines.forEach((l, i) => {
        const row = ws.getRow(head0 + 1 + i);
        l.slice(1).forEach((f, j) => { if (f) row.getCell(2 + j).value = { formula: f[0], result: f[1] }; });
        if (i === 2 || i === 5) for (let k = 1; k <= 4; k++) row.getCell(k).font = { bold: true };
      });
      ws.getCell(r, 1).value = "Value: bought and used at the buy price, kept offcuts at their reuse value, sold scrap at the sale price (see 'Scrap & cost'). Actual scrap = (buy cost − value used − reused offcuts − sale income) ÷ buy cost.";
      ws.getCell(r, 1).font = { italic: true, color: { argb: "FF64748B" } };
      r += 2;
    } else {
      ws.getCell(r++, 1).value = "Nothing has been nested yet, so there is no scrap to show.";
      r += 1;
    }

    if (opt.notes?.length) {
      ws.getCell(r++, 1).value = "Not nested / warnings";
      ws.getCell(r - 1, 1).font = { bold: true };
      for (const t of opt.notes) ws.getCell(r++, 1).value = t;
      r += 1;
    }
    ws.getCell(r, 1).value = "Utilization = used ÷ bought. Weights use 7.85 kg per m² per mm for plates and kg/m for bars; area is blank where the surface area per metre of a profile is not known.";
    ws.getCell(r, 1).font = { italic: true, color: { argb: "FF64748B" } };
    ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
    return ws;
  }
  if (mode === "both") {
    r = addTable(
      ws, r,
      [{ header: "Source" }, { header: "Qty" }, { header: "Utilization %", fmt: "0.0" }, { header: "Scrap %", fmt: "0.0" }, { header: "Remain can be used later" }],
      rows.map((x) => [x.source, x.qty, x.utilPct, x.scrapPct, x.remain ? `${x.remain}  (${x.reusePct}%)` : "—"]),
    );
    WIDTHS.forEach((w, i) => (ws.getColumn(i + 1).width = i === 4 ? 44 : Math.max(w, i === 0 ? 30 : 0)));
    for (let i = 0; i < rows.length; i++) ws.getCell(r - rows.length + i, 5).alignment = { horizontal: "left", indent: 1 };
  }

  // ------------------------------------------------------------ cost table
  const plateTon = opt.plateCostPerTon ?? 50000;
  const sectionTon = opt.sectionCostPerTon ?? 55000;
  const sell = opt.scrapSellPerKg ?? 15;
  const top = mode === "both" ? r + 1 : 1;
  const fontBase = { name: "Calibri", size: 11 };
  const GREY = "FF7F7F7F";
  const thin = { style: "thin" as const, color: { argb: "FFBFBFBF" } };
  const box = { left: thin, right: thin, top: thin, bottom: thin };
  const MONEY = '#,##0;\\(#,##0\\);"-"';

  // dark title banner, legend, three section bands
  ws.mergeCells(top, 1, top + 1, 21);
  const banner = ws.getCell(top, 1);
  banner.value = "Scrap & Cost analysis";
  banner.fill = fill("FF333F4F");
  banner.font = { ...fontBase, bold: true, size: 18, color: { argb: "FFFFFFFF" } };
  banner.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  ws.getRow(top).height = 22;
  ws.getRow(top + 1).height = 22;
  const legend = ws.getCell(top + 2, 1);
  legend.value = `${opt.projectName ? `${opt.projectName}  ·  ` : ""}Blue = input you can edit · Black = formula · LE = Egyptian pounds · prices are per kg`;
  legend.font = { ...fontBase, size: 10, italic: true, color: { argb: GREY } };
  const bandRow = top + 3;
  ws.getRow(bandRow).height = 22;
  for (const [c1, c2, text, color] of [[1, 5, "1 · What was used and bought", "FFD9D9D9"], [6, 15, "2 · Primary scrap and what can be reused", "FFC9C9C9"], [16, 21, "3 · Scrap sale and final result", "FFB7B7B7"]] as const) {
    ws.mergeCells(bandRow, c1, bandRow, c2);
    const c = ws.getCell(bandRow, c1);
    c.value = text;
    c.fill = fill(color);
    c.font = { ...fontBase, size: 12, bold: true, color: { argb: "FF1F1F1F" } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  }

  const hr = top + 4;
  const head = ws.getRow(hr);
  head.height = 48;
  HEAD.forEach((h, i) => {
    const c = head.getCell(i + 1);
    c.value = h;
    c.font = { ...fontBase, bold: true, color: { argb: "FF000000" } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.border = box;
    if (HEAD_FILL[i + 1]) c.fill = fill(HEAD_FILL[i + 1]);
  });

  const first = hr + 1;
  const last = first + rows.length - 1;
  const total = last + 1;
  const aRow = total + 4; // assumption cells
  const A = { plate: `$B$${aRow}`, section: `$B$${aRow + 1}`, sell: `$B$${aRow + 2}` };
  const BLUE = { argb: "FF0000FF" };
  const BLACK = { argb: "FF000000" };

  const sums = { B: 0, C: 0, F: 0, G: 0, I: 0, K: 0, M: 0, N: 0, O: 0, P: 0, Q: 0, R: 0, S: 0, T: 0 };
  rows.forEach((x, i) => {
    const n = first + i;
    const { B, C, D, G, J, K, L, I, M, N, O, P, Q, R, S, T } = calcCostRow(x, plateTon, sectionTon, sell);
    const v: Record<number, ExcelJS.CellValue> = {
      1: x.source,
      2: x.usedArea, 3: x.usedKg,
      4: x.costPerKg ? round(x.costPerKg, 4) : { formula: `${x.kind === "2D" ? A.plate : A.section}/1000`, result: D },
      5: x.qty, 6: x.buyArea, 7: x.buyKg,
      8: { formula: `IF(G${n}=0,0,1-C${n}/G${n})`, result: G ? 1 - C / G : 0 },
      9: { formula: `C${n}*D${n}`, result: I },
      10: round(J, 4),
      11: { formula: `(G${n}-C${n})*J${n}`, result: K },
      12: L,
      13: { formula: `K${n}*D${n}`, result: M },
      14: { formula: `K${n}*L${n}`, result: N },
      15: { formula: `G${n}-C${n}-K${n}`, result: O },
      16: { formula: `O${n}*D${n}`, result: P },
      17: { formula: `O${n}*${A.sell}`, result: Q },
      18: { formula: `(P${n}-Q${n})+(M${n}-N${n})`, result: R },
      19: { formula: `I${n}+Q${n}+N${n}`, result: S },
      20: { formula: `D${n}*G${n}`, result: T },
      21: { formula: `IF(T${n}=0,0,1-S${n}/T${n})`, result: T ? 1 - S / T : 0 },
    };
    // L (Used Later Price) starts equal to Cost /kg as a typed price: change it when reused offcuts are worth less
    const FMT: Record<number, string> = { 1: "General", 2: "#,##0.000", 3: "#,##0.00", 4: "#,##0.00", 5: "0", 6: "#,##0.000", 7: "#,##0.00", 8: "0.0%", 9: MONEY, 10: "0%", 11: "#,##0.00", 12: "#,##0.00", 13: MONEY, 14: MONEY, 15: "#,##0.00", 16: MONEY, 17: MONEY, 18: MONEY, 19: MONEY, 20: MONEY, 21: "0.0%" };
    const INPUT = new Set([2, 3, 5, 6, 7, 10, 12, ...(x.costPerKg ? [4] : [])]);
    const row = ws.getRow(n);
    row.height = 21;
    for (let c = 1; c <= 21; c++) {
      const cell = row.getCell(c);
      cell.value = v[c];
      cell.numFmt = FMT[c];
      cell.border = box;
      cell.font = c === 1 ? { ...fontBase, size: 12, color: BLACK } : { ...fontBase, color: INPUT.has(c) ? BLUE : BLACK };
      if (c === 1) cell.alignment = { horizontal: "left", vertical: "middle" };
      if (c === 5) cell.alignment = { horizontal: "center" };
      if ((c >= 6 && c <= 7) || c === 9 || c === 10) cell.fill = fill(PEACH);
      if (c === 8 || c === 21) cell.fill = fill("FFFFFF00");
    }
    sums.B += B; sums.C += C; sums.F += x.buyArea ?? 0; sums.G += G; sums.I += I; sums.K += K;
    sums.M += M; sums.N += N; sums.O += O; sums.P += P; sums.Q += Q; sums.R += R; sums.S += S; sums.T += T;
  });

  if (rows.length) {
    const tr = ws.getRow(total);
    const top$ = { top: { style: "medium" as const } };
    for (let c = 1; c <= 21; c++) tr.getCell(c).border = top$;
    tr.getCell(1).value = "TOTAL";
    tr.getCell(1).font = { ...fontBase, bold: true };
    const F3 = "#,##0.000", F2 = "#,##0.00";
    for (const [L, c, fmt] of [["B", 2, F3], ["C", 3, F2], ["F", 6, F3], ["G", 7, F2], ["I", 9, MONEY], ["K", 11, F2], ["M", 13, MONEY], ["N", 14, MONEY], ["O", 15, F2], ["P", 16, MONEY], ["Q", 17, MONEY], ["R", 18, MONEY], ["S", 19, MONEY], ["T", 20, MONEY]] as const) {
      const cell = tr.getCell(c);
      cell.value = { formula: `SUM(${L}${first}:${L}${last})`, result: sums[L] };
      cell.numFmt = fmt;
      cell.font = { ...fontBase, bold: true };
    }
    for (const [c, f, res] of [[8, `IF(G${total}=0,0,1-C${total}/G${total})`, sums.G ? 1 - sums.C / sums.G : 0], [21, `IF(T${total}=0,0,1-S${total}/T${total})`, sums.T ? 1 - sums.S / sums.T : 0]] as const) {
      const cell = tr.getCell(c);
      cell.value = { formula: f, result: res };
      cell.numFmt = "0.0%";
      cell.font = { ...fontBase, bold: true };
    }
    const units = ws.getCell(total + 1, 1);
    units.value = "Units: area m² · weight kg · cost / price in LE";
    units.font = { ...fontBase, size: 9, italic: true, color: { argb: GREY } };

    // scrap % of everything bought / of everything used
    for (const [dy, label, f, res, fmt2, fmt3, res3, f3] of [
      [3, "Scrap % from Bought Mat.", `1-S${total}/T${total}`, sums.T ? 1 - sums.S / sums.T : 0, "0.0%", MONEY, (sums.T ? 1 - sums.S / sums.T : 0) * sums.T, `T${total + 3}*T${total}`],
      [4, "Scrap % from Used Mat.", `R${total}/I${total}`, sums.I ? sums.R / sums.I : 0, "0.0%", MONEY, (sums.I ? sums.R / sums.I : 0) * sums.I, `T${total + 4}*I${total}`],
    ] as const) {
      const l = ws.getCell(total + dy, 19);
      l.value = label;
      l.font = { ...fontBase };
      l.alignment = { horizontal: "right", wrapText: true };
      const p = ws.getCell(total + dy, 20);
      p.value = { formula: f, result: res };
      p.numFmt = fmt2;
      p.font = dy === 4 ? { ...fontBase, bold: true, color: { argb: "FFFF0000" } } : { ...fontBase };
      if (dy === 4) p.fill = fill("FFFFFF00");
      const q = ws.getCell(total + dy, 21);
      q.value = { formula: f3, result: res3 };
      q.numFmt = fmt3;
      q.font = { ...fontBase };
    }
  }

  // assumptions the formulas read
  const assume: [string, number][] = [["St37 plate cost (LE / ton)", plateTon], ["Hot-rolled section cost (LE / ton)", sectionTon], ["Scrap sale price (LE / kg)", sell]];
  const at = ws.getCell(aRow - 1, 1);
  at.value = "Assumptions";
  at.font = { ...fontBase, size: 12, bold: true };
  ws.getRow(aRow - 1).height = 30;
  assume.forEach(([label, val], i) => {
    const l = ws.getCell(aRow + i, 1);
    l.value = label;
    l.font = { ...fontBase, bold: true };
    const c = ws.getCell(aRow + i, 2);
    c.value = val;
    c.fill = fill("FFFFFF99");
    c.font = { ...fontBase, color: BLUE };
    c.border = box;
    c.numFmt = "#,##0";
  });
  const note = (row: number, text: string) => {
    const c = ws.getCell(row, 1);
    c.value = text;
    c.font = { ...fontBase, size: 9, italic: true, color: { argb: GREY } };
  };
  note(aRow + assume.length + 1, "Cost /kg = LE per ton ÷ 1000. “Used Later Price” starts equal to Cost /kg — type a lower price if the reused offcuts are worth less.");
  note(aRow + assume.length + 2, "% Used Later starts as the share of the primary scrap that is a keepable remnant (see “Raw material needed”): lower it if you will not reuse all of it.");

  let nr = aRow + assume.length + 4;
  if (mode === "both" && opt.notes?.length) {
    ws.getCell(nr++, 1).value = "Not nested / warnings";
    ws.getCell(nr - 1, 1).font = { bold: true };
    for (const t of opt.notes) ws.getCell(nr++, 1).value = t;
  }
  if (mode === "cost") {
    [13, 13, 13, 10, 9, 11, 12, 11, 14, 9, 13, 11, 13, 13, 11, 13, 11, 14, 15, 14, 13].forEach((w, i) => { if (i > 0) ws.getColumn(i + 1).width = w; });
    ws.getColumn(1).width = 30;
    ws.views = [{ state: "frozen", xSplit: 1, ySplit: hr, showGridLines: false }];
  }
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  return ws;
}

/** Percent split of one bought amount: used / reusable leftovers / scrap (sums to 100). */
export function split(used: number, reuse: number, total: number) {
  const u = pct(used, total), re = pct(reuse, total);
  return { utilPct: u, reusePct: re, scrapPct: total > 0 ? round(Math.max(0, 100 - u - re), 1) : 0 };
}
