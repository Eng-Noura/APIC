import { describe, expect, it } from "vitest";
import {
  COLUMNS, ROWS_STEP, TAB_IDS, accessoryKind, defaultVisibleColumns, emptyLookups, nextSort, partStatus, progressLabel, sortRows,
  splitByTab, tabOf, totalsOf, visibleColumns, type PartListRow,
} from "./part-table-model";
import type { TakeoffDrawingRow, TakeoffPartRow } from "./types";

const part = (o: Partial<TakeoffPartRow>): TakeoffPartRow => ({
  id: "p", itemNo: 1, description: "Plate", material: "S235JR", partType: "PLATE", side: "EXTERNAL", groupId: null, posNo: null,
  qtyPerAssembly: 1, remark: null, scopeId: null, workOrderGroupId: null, nestKind: null, nestPartId: null, qty: 1,
  thicknessMm: 8, geometry: { width: 1, length: 2 }, areaFormula: null, paintSides: 2, totalArea: 1, volume: 0, weightKg: 10, paintAreaSqm: 2,
  buyWeightKg: null, scrapKg: null, scrapPct: null, dxf: null, ...o,
});
const dxf = (valid: boolean) => ({ id: "d", fileName: "a.dxf", filePath: "/a.dxf", valid, errorMessage: valid ? null : "bad", unitsDetected: "mm", areaSqm: 1, bboxWidthMm: 1, bboxHeightMm: 1, outerContourCount: 1, holeCount: 0, unitsWarning: null });

const drawings: TakeoffDrawingRow[] = [
  { id: "D1", drawingNumber: "NESTING", title: "Plates", weightFromDwg: null, parts: [part({ id: "a", itemNo: 1 }), part({ id: "b", itemNo: 2, partType: "HOT_ROLLED", geometry: { profile: "IPE120", length: 2.4 } })] },
  { id: "D2", drawingNumber: "ACCESSORIES", title: "Bolts", weightFromDwg: null, parts: [part({ id: "c", itemNo: 1, partType: "ACCESSORY", description: "Hex-Head Bolt DIN 933 - M16 x 50", geometry: { unit: "pcs", unitWeightKg: 0.1 } }), part({ id: "d", itemNo: 2, partType: "CONE", geometry: { d1: 1, d2: 2, height: 1 } })] },
];

describe("the three tables", () => {
  it("puts every part in exactly the table the existing routing says", () => {
    expect(tabOf({ partType: "PLATE" })).toBe("2D");
    expect(tabOf({ partType: "HOT_ROLLED" })).toBe("1D");
    expect(tabOf({ partType: "PIPE" })).toBe("1D");
    expect(tabOf({ partType: "CONE" })).toBe("1D");
    expect(tabOf({ partType: "ACCESSORY" })).toBe("ACC");
  });
  it("splits without losing, duplicating or mixing parts", () => {
    const s = splitByTab(drawings);
    expect(s["2D"].map((r) => r.part.id)).toEqual(["a"]);
    expect(s["1D"].map((r) => r.part.id)).toEqual(["b", "d"]);
    expect(s.ACC.map((r) => r.part.id)).toEqual(["c"]);
    expect(TAB_IDS.flatMap((t) => s[t]).length).toBe(4);
  });
  it("keeps the drawing each part is in", () => {
    expect(splitByTab(drawings).ACC[0]).toMatchObject({ drawingId: "D2", drawingNumber: "ACCESSORIES" });
  });
});

describe("columns", () => {
  it("every table has Item, Description and Actions locked", () => {
    for (const t of TAB_IDS) {
      const locked = COLUMNS[t].filter((c) => c.locked).map((c) => c.id);
      expect(locked).toEqual(expect.arrayContaining(["item", "description", "actions"]));
    }
  });
  it("column ids are unique inside a table", () => {
    for (const t of TAB_IDS) expect(new Set(COLUMNS[t].map((c) => c.id)).size).toBe(COLUMNS[t].length);
  });
  it("shows what the brief asks for by default", () => {
    expect(defaultVisibleColumns("2D")).toEqual(expect.arrayContaining(["thickness", "paint", "totalArea", "paintArea", "weight", "dxf"]));
    expect(defaultVisibleColumns("1D")).toEqual(expect.arrayContaining(["length", "weight"]));
    expect(defaultVisibleColumns("ACC")).toEqual(expect.arrayContaining(["unit", "unitWeight", "weight"]));
    expect(defaultVisibleColumns("1D")).not.toContain("paintArea");
  });
  it("information that is off by default is still reachable in Column settings", () => {
    expect(COLUMNS["1D"].map((c) => c.id)).toEqual(expect.arrayContaining(["thickness", "paint", "totalArea", "paintArea", "drawing", "posNo", "remark"]));
  });
  it("a saved choice keeps the locked columns and drops unknown ids", () => {
    const ids = visibleColumns("2D", ["qty", "nope"]).map((c) => c.id);
    expect(ids).toEqual(["item", "description", "qty", "actions"]);
  });
});

describe("status", () => {
  it("2D: DXF error > in nest > ready > no DXF", () => {
    expect(partStatus(part({ dxf: dxf(false) })).label).toBe("DXF error");
    expect(partStatus(part({ dxf: dxf(true), nestKind: "2D", nestPartId: 3 })).label).toBe("In nest");
    expect(partStatus(part({ dxf: dxf(true) })).label).toBe("Ready to nest");
    expect(partStatus(part({})).label).toBe("No DXF");
  });
  it("1D: in nest, ready, not nestable (cone), incomplete (no length)", () => {
    expect(partStatus(part({ partType: "HOT_ROLLED", geometry: { profile: "IPE", length: 2 }, nestKind: "1D", nestPartId: 1 })).label).toBe("In nest");
    expect(partStatus(part({ partType: "HOT_ROLLED", geometry: { profile: "IPE", length: 2 } })).label).toBe("Ready to nest");
    expect(partStatus(part({ partType: "CONE", geometry: {} })).label).toBe("Not nestable");
    expect(partStatus(part({ partType: "HOT_ROLLED", geometry: { profile: "IPE" } })).label).toBe("Incomplete");
  });
  it("accessories: weight set or not", () => {
    expect(partStatus(part({ partType: "ACCESSORY", geometry: { unit: "pcs", unitWeightKg: 0.2 } })).label).toBe("Weight set");
    expect(partStatus(part({ partType: "ACCESSORY", geometry: { unit: "pcs" } })).label).toBe("No weight");
  });
});

describe("accessory kind (a label only)", () => {
  it("reads bolt / nut / washer from the description", () => {
    expect(accessoryKind(part({ description: "Hex-Head Bolt DIN 933 - M16 x 50" }))).toBe("Bolt");
    expect(accessoryKind(part({ description: "Hex Nut DIN 934 - M16 x 2" }))).toBe("Nut");
    expect(accessoryKind(part({ description: "Washer DIN 125 - A 17" }))).toBe("Washer");
    expect(accessoryKind(part({ description: "Gasket 3mm" }))).toBe("Accessory");
  });
});

describe("sorting", () => {
  const rows: PartListRow[] = [3, 1, 2].map((w, i) => ({ part: part({ id: String(i), itemNo: i + 1, weightKg: w, material: i === 1 ? null : "S" + i }), drawingId: "D", drawingNumber: "D", drawingTitle: "" }));
  const ids = (r: PartListRow[]) => r.map((x) => x.part.id);
  it("sorts by a number, both ways", () => {
    expect(ids(sortRows(rows, { col: "weight", dir: "asc" }, emptyLookups()))).toEqual(["1", "2", "0"]);
    expect(ids(sortRows(rows, { col: "weight", dir: "desc" }, emptyLookups()))).toEqual(["0", "2", "1"]);
  });
  it("empty values are always last", () => {
    expect(ids(sortRows(rows, { col: "material", dir: "asc" }, emptyLookups()))).toEqual(["0", "2", "1"]);
    expect(ids(sortRows(rows, { col: "material", dir: "desc" }, emptyLookups()))).toEqual(["2", "0", "1"]);
  });
  it("no sort = the order the data came in", () => {
    expect(sortRows(rows, null, emptyLookups())).toBe(rows);
  });
  it("header click cycles asc → desc → natural order", () => {
    const a = nextSort(null, "weight");
    expect(a).toEqual({ col: "weight", dir: "asc" });
    const b = nextSort(a, "weight");
    expect(b).toEqual({ col: "weight", dir: "desc" });
    expect(nextSort(b, "weight")).toBeNull();
    expect(nextSort(b, "qty")).toEqual({ col: "qty", dir: "asc" });
  });
});

describe("progress label (no numbered pages)", () => {
  it("says how many are shown", () => {
    expect(progressLabel(162, 162)).toBe("Showing all 162 parts");
    expect(progressLabel(50, 162)).toBe("Showing 50 of 162 parts");
    expect(progressLabel(1, 1)).toBe("Showing all 1 part");
    expect(ROWS_STEP).toBeGreaterThan(100);
  });
});

describe("totals", () => {
  it("adds up what the rows hold, treating empty as 0", () => {
    const rows = splitByTab(drawings)["1D"];
    expect(totalsOf(rows)).toEqual({ count: 2, weightKg: 20, areaSqm: 2, paintSqm: 4 });
    expect(totalsOf([])).toEqual({ count: 0, weightKg: 0, areaSqm: 0, paintSqm: 0 });
  });
});
