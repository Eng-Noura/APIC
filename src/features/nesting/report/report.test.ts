import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildReport1D } from "./report-1d";
import { buildReport2D, rawRows2D } from "./report-2d";
import { round } from "./excel-common";
import { runOptimize1D, addPiece, addSource, type Counters1D, type Piece1D, type Source1D, type Settings1D } from "../nest-boost-1d/engine";
import type { Group, OptResult, Settings } from "../nest-boost/engine";

// 1x1 transparent PNG
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

function rowByFirstCell(ws: ExcelJS.Worksheet, v: string): ExcelJS.Row {
  let found: ExcelJS.Row | undefined;
  ws.eachRow((row) => { if (row.getCell(1).value === v && !found) found = row; });
  if (!found) throw new Error(`no row starting with ${v}`);
  return found;
}

async function load(blob: Blob) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await blob.arrayBuffer()) as unknown as Parameters<typeof wb.xlsx.load>[0]);
  return wb;
}

describe("1D report", () => {
  const S: Settings1D = { kerf: 3, leftTrim: 10, rightTrim: 10, gripping: 0, minimizeLayoutCount: false, maxPartsInLayout: 0, maxDistinctLengthsInLayout: 0, minLengthDiffInLayout: 0, remnantMinLength: 300, restrictedRestFrom: 0, restrictedRestTo: 0 };
  it("builds all sheets with consistent totals", async () => {
    const pc: Counters1D = { id: 0, sn: 0 };
    const sc: Counters1D = { id: 100, sn: 0 };
    let pieces: Piece1D[] = [];
    pieces = addPiece(pieces, { name: "A", profile: "IPE120", material: "S235", length: 2450, qty: 4 }, pc);
    pieces = addPiece(pieces, { name: "B", profile: "IPE120", material: "S235", length: 1000, qty: 3 }, pc);
    let sources: Source1D[] = [];
    sources = addSource(sources, { profile: "IPE120", material: "S235", length: 6000, qty: null, cost: 100, description: "" }, sc);
    const result = runOptimize1D(pieces, sources, S);
    const blob = await buildReport1D({ projectName: "P1", result, S, pieces, sources, renderBar: () => ({ dataUrl: PNG, width: 1200, height: 44 }) });
    const wb = await load(blob);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Raw material", "Layouts", "Remnants", "Cut list", "Parts", "Layout images"]);
    const parts = wb.getWorksheet("Parts")!;
    // required 4+3, all cut
    expect(parts.getRow(2).getCell(6).value).toBe(4);
    expect(parts.getRow(2).getCell(8).value).toBe(0);
    expect(wb.getWorksheet("Layout images")!.getImages().length).toBe(result.layouts.length);
  });
});

describe("2D report", () => {
  it("computes used/scrap area and weight per sheet", async () => {
    const S: Settings = { W: 2000, H: 1000, mg: 5, gp: 5, cell: 5, ro: 2, x0: 0, GW: 0, GH: 0 };
    const g: Group = { id: 1, sn: 1, name: "Plate A", qty: 3, th: 10, material: "S235", outer: [], holes: [], w: 500, h: 400, area: 200000, per: 0 };
    const item = (x: number) => ({ g, rot: 0, x, y: 0 });
    const result: OptResult = { sheets: [{ items: [item(0), item(600), item(1200)], th: 10, material: "S235", used: 0 }], un: [], skip: [] };
    const blob = await buildReport2D({ result, S, groups: [g], renderSheet: () => ({ dataUrl: PNG, width: 1000, height: 500 }) });
    const wb = await load(blob);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Raw material", "Sheets", "Parts", "Layouts"]);
    const sh = wb.getWorksheet("Sheets")!.getRow(2);
    expect(sh.getCell(6).value).toBe(0.6); // used m2 = 3 x 0.2
    expect(sh.getCell(7).value).toBe(1.4); // scrap m2
    expect(sh.getCell(9).value).toBe(109.9); // scrap kg = 1.4 * 10 * 7.85
    expect(wb.getWorksheet("Parts")!.getRow(2).getCell(5).value).toBe(3);
    expect(wb.getWorksheet("Layouts")!.getImages().length).toBe(1);

    // the short table of the Raw material sheet: what to buy, how it is used, what can be reused
    const raw = wb.getWorksheet("Raw material")!;
    const at = rowByFirstCell(raw, "sheet 2000x1000x10 · S235");
    expect(at.getCell(2).value).toBe(1); // qty
    expect(at.getCell(3).value).toBe(30); // utilization %
    expect(at.getCell(4).value).toBe(70); // scrap %
    expect(at.getCell(5).value).toBe("—"); // sheet is not trimmed: nothing to reuse
    // the cost table (same columns as the scrap-management sheet) with live formulas
    const head = rowByFirstCell(raw, "Item");
    expect(head.getCell(21).value).toBe("Actual Scrap");
    const c = raw.getRow(Number(head.number) + 1);
    expect(c.getCell(2).value).toBe(0.6); // used area
    expect(c.getCell(3).value).toBe(47.1); // used kg = 0.6 * 10 * 7.85
    expect(c.getCell(7).value).toBe(157); // buy kg = 2 * 10 * 7.85
    expect((c.getCell(4).value as { formula: string }).formula).toMatch(/\/1000$/); // cost per ton / 1000 -> LE per kg
    expect((c.getCell(9).value as { formula: string }).formula).toBe(`C${c.number}*D${c.number}`);
    expect((c.getCell(4).value as { result: number }).result).toBe(50);
  });

  it("buys a trimmed sheet at its cut size (not the full stock sheet with a leftover strip)", async () => {
    const S: Settings = { W: 6000, H: 1500, mg: 5, gp: 5, cell: 5, ro: 2, x0: 0, GW: 0, GH: 0 };
    const g: Group = { id: 1, sn: 1, name: "Plate A", qty: 1, th: 6, material: "S235", outer: [], holes: [], w: 500, h: 400, area: 200000, per: 0 };
    const trimmed = { items: [{ g, rot: 0, x: 0, y: 0 }], th: 6, material: "S235", used: 0, W: 4533, H: 1500, stockW: 6000, stockH: 1500 };
    const full = { ...trimmed, W: 6000 };
    const raw = rawRows2D({ sheets: [trimmed, { ...trimmed }, full], un: [], skip: [] }, S);
    expect(raw).toHaveLength(2);
    const a = raw.find((r) => r.source.startsWith("sheet 6000"))!, b = raw.find((r) => r.source.startsWith("sheet 4533"))!;
    expect(a.source).toBe("sheet 6000x1500x6 · S235");
    expect(a.qty).toBe(1);
    expect(b.source).toBe("sheet 4533x1500x6 · S235");
    expect(b.qty).toBe(2);
    expect(b.remain).toBe("");
    expect(b.utilPct + b.reusePct + b.scrapPct).toBeCloseTo(100, 1);
    expect(b.buyKg).toBe(round(2 * 4.5 * 1.5 * 6 * 7.85 * 1.0 * (4533 / 4500), 2));
  });

  it("weight and area follow the piece's TYPE, not its name", () => {
    expect(weightPerMeterOf("FLAT_BAR", "50*125")).toBeCloseTo(50 * 125 * 0.00785, 5);
    expect(areaPerMeterOf("FLAT_BAR", "50*125")).toBeCloseTo((2 * 175) / 1000, 5);
    expect(weightPerMeterOf("BAR", "25x25")).toBeCloseTo(25 * 25 * 0.00785, 5);
    expect(weightPerMeterOf("BAR", "Ø20")).toBeCloseTo(Math.PI * 100 * 0.00785, 4);
    expect(weightPerMeterOf("PIPE", "PIPE OD60x3")).toBeCloseTo(Math.PI * 57 * 3 * 0.00785, 4);
    expect(weightPerMeterOf("HOT_ROLLED", "50*125")).toBeNull(); // hot rolled is looked up, never guessed from a size
  });

});

import { buildReportCombined, REPORT_TABS } from "./report-combined";
import { costTotalRow } from "./raw-material";
import { areaPerMeterOf, profileAreaPerMeter, profileWeightPerMeter, weightPerMeterOf } from "./profile-weight";
import type { PartListInput } from "./part-list-tabs";
import type { TakeoffPartRow } from "@/features/takeoff/types";

describe("project report (seven tabs)", () => {
  const S2: Settings = { W: 2000, H: 1000, mg: 5, gp: 5, cell: 5, ro: 2, x0: 0, GW: 0, GH: 0 };
  const g: Group = { id: 1, sn: 1, name: "Plate A", qty: 1, th: 10, material: "S235", outer: [], holes: [], w: 500, h: 400, area: 200000, per: 0 };
  const d2 = { result: { sheets: [{ items: [{ g, rot: 0, x: 0, y: 0 }], th: 10, material: "S235", used: 0 }], un: [], skip: [] } as OptResult, S: S2, groups: [g] };
  const S1: Settings1D = { kerf: 3, leftTrim: 10, rightTrim: 10, gripping: 0, minimizeLayoutCount: false, maxPartsInLayout: 0, maxDistinctLengthsInLayout: 0, minLengthDiffInLayout: 0, remnantMinLength: 300, restrictedRestFrom: 0, restrictedRestTo: 0 };
  const pieces = addPiece([], { name: "A", profile: "FB50x10", material: "S235", length: 1000, qty: 5 }, { id: 0, sn: 0 });
  const sources = addSource([], { profile: "FB50x10", material: "S235", length: 6000, qty: null, cost: 0, description: "" }, { id: 100, sn: 0 });
  const d1 = { result: runOptimize1D(pieces, sources, S1), S: S1, pieces, sources };

  const part = (o: Partial<TakeoffPartRow>): TakeoffPartRow => ({
    id: `p${Math.random()}`, itemNo: 1, description: "", material: "S235", partType: "PLATE", side: "EXTERNAL", groupId: null, posNo: null,
    qtyPerAssembly: 1, remark: null, scopeId: null, workOrderGroupId: null, nestKind: null, nestPartId: null, qty: 1, thicknessMm: 10,
    geometry: {}, areaFormula: null, paintSides: 2, totalArea: 0, volume: 0, weightKg: 0, paintAreaSqm: 0, buyWeightKg: null, scrapKg: null, scrapPct: null, dxf: null, ...o,
  });
  const partList: PartListInput = {
    lists: { assemblies: [{ id: "a1", code: "A", name: "Conveyor", qty: 2, parentId: null }], scopes: [], workOrders: [] },
    drawings: [{
      id: "d", drawingNumber: "DWG-1", title: "", weightFromDwg: null,
      parts: [
        part({ itemNo: 1, description: "PL 260x260", groupId: "a1", posNo: "1", qty: 28, qtyPerAssembly: 14, geometry: { width: 0.26, length: 0.26 }, totalArea: 1.8928, weightKg: 148.585 }),
        part({ itemNo: 2, description: "Hopper cone", partType: "CONE", thicknessMm: 6, qty: 1, geometry: { d1: 0.5, d2: 0.3, height: 0.4 }, totalArea: 0.2, weightKg: 9.42 }),
        part({ itemNo: 3, description: "Column HEB 160", partType: "HOT_ROLLED", thicknessMm: null, qty: 28, geometry: { profile: "HEB 160", length: 1, weightPerMeter: 42.6, paintAreaPerMeter: 0.918 }, weightKg: 1192.8, paintAreaSqm: 25.704 }),
        part({ itemNo: 4, description: "Stiffener", partType: "HOT_ROLLED", thicknessMm: null, qty: 4, geometry: { profile: "FB 50x10", length: 0.5, weightPerMeter: 3.925, paintAreaPerMeter: 0.12 }, weightKg: 7.85, paintAreaSqm: 0.24 }),
        part({ itemNo: 5, description: "Pipe rail", partType: "PIPE", thicknessMm: 3.2, qty: 2, geometry: { od: 0.0603, length: 2 }, totalArea: 0.7578, weightKg: 22.5 }),
        part({ itemNo: 6, description: "Bolt M16", partType: "ACCESSORY", thicknessMm: null, qty: 100, geometry: { unit: "pcs", unitWeightKg: 0.12 }, weightKg: 12 }),
      ],
    }],
  };
  const rowOf = (ws: ExcelJS.Worksheet, first: string, nth = 1) => {
    let k = 0, found: ExcelJS.Row | undefined;
    ws.eachRow((row) => { if (row.getCell(1).value === first && ++k === nth) found = row; });
    if (!found) throw new Error(`no row ${first}`);
    return found;
  };
  const rowWith = (ws: ExcelJS.Worksheet, col: number, v: string) => {
    let found: ExcelJS.Row | undefined;
    ws.eachRow((row) => { if (row.getCell(col).value === v && !found) found = row; });
    if (!found) throw new Error(`no row with ${v}`);
    return found;
  };

  it("has exactly the seven tabs, in order", async () => {
    const wb = await load(await buildReportCombined({ projectName: "P", partList, d2, d1 }));
    expect(wb.worksheets.map((w) => w.name)).toEqual([...REPORT_TABS]);
    // still seven tabs with nothing at all
    const empty = await load(await buildReportCombined({}));
    expect(empty.worksheets.map((w) => w.name)).toEqual([...REPORT_TABS]);
  });

  it("colours the tabs: dark overview, red scrap & cost, blue for plates, green for bars", async () => {
    const wb = await load(await buildReportCombined({ projectName: "P", partList, d2, d1 }));
    const c = (n: string) => wb.getWorksheet(n)!.properties.tabColor?.argb;
    expect(c("Overview")).toBe("FF333F4F");
    expect(c("Scrap & cost")).toBe("FFC00000");
    expect(c("Part list - Plates (2D)")).toBe(c("Data - nested plates"));
    expect(c("Part list - Sections & pipes")).toBe(c("Data - nested bars"));
    expect(c("Part list - Plates (2D)")).not.toBe(c("Part list - Sections & pipes"));
  });

  it("Part List tabs: plates and cones / sections, flat bars and pipes / accessories, in assembly order", async () => {
    const wb = await load(await buildReportCombined({ projectName: "P", partList, d2, d1 }));
    const pl = wb.getWorksheet("Part list - Plates (2D)")!;
    const plate = rowWith(pl, 3, "PL 260x260");
    expect(plate.getCell(1).value).toBe("A — Conveyor");
    expect(plate.getCell(7).value).toBe("260 × 260");
    expect(plate.getCell(9).value).toBe(28); // total qty
    expect(plate.getCell(11).value).toBe(1.8928); // total area
    expect(rowWith(pl, 3, "Hopper cone").getCell(7).value).toBe("Ø500 / Ø300 × H 400");
    expect(rowWith(pl, 3, "Hopper cone").getCell(4).value).toBe("Cone");
    expect(JSON.stringify(pl.getSheetValues())).not.toContain("HEB 160"); // sections do not leak into the plates tab

    const sec = wb.getWorksheet("Part list - Sections & pipes")!;
    const heb = rowWith(sec, 3, "Column HEB 160");
    expect(heb.getCell(4).value).toBe("Hot rolled");
    expect(heb.getCell(7).value).toBe(1000); // length mm
    expect(heb.getCell(10).value).toBe(42.6); // kg / m
    expect(heb.getCell(13).value).toBe(25.704); // total surface area
    expect(rowWith(sec, 3, "Stiffener").getCell(4).value).toBe("Flat bar");
    const pipe = rowWith(sec, 3, "Pipe rail");
    expect(pipe.getCell(4).value).toBe("Pipe");
    expect(pipe.getCell(6).value).toBe("Ø60 × 3.2");

    const acc = wb.getWorksheet("Accessories")!;
    const bolt = rowWith(acc, 3, "Bolt M16");
    expect(bolt.getCell(6).value).toBe(100);
    expect(bolt.getCell(7).value).toBe("pcs");
    expect(bolt.getCell(9).value).toBe(12);
  });

  it("Overview: what to buy with weight, area, utilization and leftovers; plates and bars together", async () => {
    const wb = await load(await buildReportCombined({ projectName: "P", partList, d2, d1 }));
    const ws = wb.getWorksheet("Overview")!;
    const plate = rowWith(ws, 1, "sheet 2000x1000x10 · S235");
    expect(plate.getCell(3).value).toBe(1);
    expect(plate.getCell(4).value).toBe(157); // bought kg = 2 m² × 10 mm × 7.85
    expect(plate.getCell(6).value).toBe(2); // bought area
    expect(plate.getCell(8).value).toBe(10); // utilization %: 0.2 of 2 m²
    const bar = rowWith(ws, 1, "FB50x10  L=6000 · S235");
    expect(bar.getCell(4).value).toBe(23.55); // 6 m × 3.925 kg/m
    expect(bar.getCell(6).value).toBe(0.72); // 6 m × 0.12 m²/m (flat bar worked out from its size)
    expect(bar.getCell(7).value).toBe(0.6);
    expect(bar.getCell(8).value).toBe(83.3);
    // a section that is not in the reports' own short table is weighed and measured from the section library
    const heb = profileWeightPerMeter("HEB 160");
    expect(heb).toBe(42.6);
    expect(profileAreaPerMeter("HEB 160") as number).toBeCloseTo(0.918, 2);
    expect(profileWeightPerMeter("SHS 100x100x5") as number).toBeCloseTo(14.4, 0);
    const total = rowWith(ws, 1, "TOTAL");
    expect(total.getCell(3).value).toBe(2); // sheets + bars to buy
    expect(total.getCell(4).value as number).toBeCloseTo(180.55, 0); // 157 + 23.55 kg
  });

  it("Overview: accessories with their counts, and the scrap — primary, and after reuse and sale — linked to Scrap & cost", async () => {
    const wb = await load(await buildReportCombined({ projectName: "P", partList, d2, d1 }));
    const ov = wb.getWorksheet("Overview")!;
    const bolt = rowWith(ov, 1, "Bolt M16");
    expect(bolt.getCell(3).value).toBe("pcs");
    expect(bolt.getCell(4).value).toBe(100); // how many
    expect(bolt.getCell(5).value).toBe(12); // kg
    // the scrap summary points at the TOTAL row of the Scrap & cost sheet, wherever that is
    const sc = wb.getWorksheet("Scrap & cost")!;
    const T = Number(rowWith(sc, 1, "TOTAL").number);
    expect(T).toBe(costTotalRow(2));
    const primary = rowWith(ov, 1, "Primary scrap (bought − used)");
    const kg = primary.getCell(2).value as { formula: string; result: number };
    expect(kg.formula).toBe(`'Scrap & cost'!G${T}-'Scrap & cost'!C${T}`);
    expect(kg.result).toBeCloseTo(145.2, 0); // 180.55 bought − 35.3 used
    const actual = rowWith(ov, 1, "Actual scrap (after reuse and sale)");
    expect((actual.getCell(3).value as { formula: string }).formula).toBe(`'Scrap & cost'!U${T}`);
    expect((actual.getCell(4).value as { formula: string }).formula).toBe(`'Scrap & cost'!T${T}-'Scrap & cost'!S${T}`);
    expect(actual.getCell(2).value).toBeNull(); // a value, not a weight
    expect((rowWith(ov, 1, "Sold as scrap (what is left)").getCell(4).value as { formula: string }).formula).toBe(`'Scrap & cost'!Q${T}`);
  });

  it("Scrap & cost looks like the approved sheet: banner, three bands, legend, frozen header", async () => {
    const sc = (await load(await buildReportCombined({ projectName: "P", partList, d2, d1 }))).getWorksheet("Scrap & cost")!;
    expect(sc.getCell("A1").value).toBe("Scrap & Cost analysis");
    expect(sc.getCell("A4").value).toBe("1 · What was used and bought");
    expect(sc.getCell("F4").value).toBe("2 · Primary scrap and what can be reused");
    expect(sc.getCell("P4").value).toBe("3 · Scrap sale and final result");
    expect(String(sc.getCell("A3").value)).toContain("Blue = input you can edit");
    expect(sc.getCell("A5").value).toBe("Item");
    expect(sc.views[0]).toMatchObject({ state: "frozen", xSplit: 1, ySplit: 5 });
    expect(sc.getCell("B6").font?.color?.argb).toBe("FF0000FF"); // data from the nest is blue (an input), formulas are black
    expect(sc.getCell("I6").font?.color?.argb).toBe("FF000000");
  });

  it("Scrap & cost: the cost table with live formulas, plates 50 LE/kg and sections 55 LE/kg", async () => {
    const ws = (await load(await buildReportCombined({ projectName: "P", partList, d2, d1 }))).getWorksheet("Scrap & cost")!;
    const head = rowWith(ws, 1, "Item");
    expect(head.getCell(21).value).toBe("Actual Scrap");
    const plate = ws.getRow(Number(head.number) + 1);
    const bar = ws.getRow(Number(head.number) + 2);
    expect(plate.getCell(7).value).toBe(157);
    expect((plate.getCell(4).value as { result: number }).result).toBe(50);
    expect((bar.getCell(4).value as { result: number }).result).toBe(55);
    expect((plate.getCell(9).value as { formula: string }).formula).toBe(`C${plate.number}*D${plate.number}`);
    expect((rowWith(ws, 1, "TOTAL").getCell(7).value as { result: number }).result).toBeCloseTo(157 + 23.55, 2);
  });

  it("Data of nested plates and bars", async () => {
    const wb = await load(await buildReportCombined({ projectName: "P", partList, d2, d1 }));
    const pl = wb.getWorksheet("Data - nested plates")!;
    const mat = rowWith(pl, 1, "S235");
    expect(mat.getCell(2).value).toBe(10);
    expect(mat.getCell(3).value).toBe(1); // sheets used
    const bars = wb.getWorksheet("Data - nested bars")!;
    const t1 = rowOf(bars, "FB50x10", 1); // table 1: per profile and bar length
    expect(t1.getCell(3).value).toBe(6000);
    expect(t1.getCell(4).value).toBe(1);
    expect(t1.getCell(9).value).toBeLessThan(1); // scrap %: the 0.99 m left is kept, not scrapped
    const t2 = rowOf(bars, "FB50x10", 2); // table 2: one row per leftover length
    expect(t2.getCell(3).value).toBe(6000);
    expect(t2.getCell(4).value).toBe(1); // one bar gives it
    expect(t2.getCell(5).value as number).toBeGreaterThan(900);
    expect(t2.getCell(5).value as number).toBeLessThan(1000);
    // nothing nested: the two nest tabs say so
    const none = await load(await buildReportCombined({ partList }));
    expect(JSON.stringify(none.getWorksheet("Data - nested plates")!.getSheetValues())).toContain("No 2D nest");
    expect(JSON.stringify(none.getWorksheet("Data - nested bars")!.getSheetValues())).toContain("No 1D nest");
  });
});
