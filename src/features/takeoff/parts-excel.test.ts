import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseExcelParts, shapeToPart, cylPartArcMm, previewWeightKg, setsForAssembly, type ExcelSheetData } from "./parts-excel";
import { readExcelSheets } from "./parts-excel-reader";
import { evalFormula } from "@/server/calc/formula";
import { takeoffPartSchema } from "@/server/validators/takeoff";
import { buildSectionLibrary, findSection } from "@/server/calc/steel-sections";

// The template people download is EMPTY. The tests that need real rows read this copy of it, which still has the example rows.
const TEMPLATE = path.resolve(__dirname, "__fixtures__/SteelFlow_Part_List_Example.xlsx");
const SHIPPED = path.resolve(__dirname, "../../../public/templates/SteelFlow_Part_List_Template.xlsx");
const near = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe("the shipped template", () => {
  it("is empty: all three sheets are there, with no part in them", async () => {
    const res = parseExcelParts(await readExcelSheets(new Uint8Array(readFileSync(SHIPPED))));
    expect(res.sheetsRead).toEqual(["2D Parts", "1D Parts", "Accessories"]);
    expect(res.rows).toHaveLength(0);
  });

  it("reads every example row, each one valid for the parts API", async () => {
    const buf = readFileSync(TEMPLATE);
    const sheets = await readExcelSheets(new Uint8Array(buf));
    const res = parseExcelParts(sheets);
    expect(res.sheetsRead).toEqual(["2D Parts", "1D Parts", "Accessories"]);
    expect(res.rows).toHaveLength(8 + 4 + 3);
    for (const r of res.rows) {
      expect(r.problem, `${r.sheet} row ${r.row}`).toBeNull();
      const ok = takeoffPartSchema.safeParse({ drawingId: "d", itemNo: 1, description: r.description, qty: r.qtyPerSet, ...r.body });
      expect(ok.success, `${r.sheet} row ${r.row}: ${JSON.stringify(ok.error?.flatten())}`).toBe(true);
    }
  });

  it("gives the same weights as the template's own calculated columns", async () => {
    const sheets = await readExcelSheets(new Uint8Array(readFileSync(TEMPLATE)));
    const res = parseExcelParts(sheets);
    // template per-piece weights (kg) as calculated in Excel (column "Calc wt / pc")
    const expected: Record<string, number> = {
      "2D Parts:5": 45.8002755, "2D Parts:6": 1.1775, "2D Parts:7": 3.5325, "2D Parts:8": 17.953573696735,
      "2D Parts:9": 37.9274342901275, "2D Parts:10": 197.292018645439, "2D Parts:11": 65.1999565543398, "2D Parts:12": 8.13829576912436,
      "1D Parts:5": 14.9499, "1D Parts:6": 28.0476, "1D Parts:7": 25.275, "1D Parts:8": 20.2954299580563,
    };
    for (const r of res.rows) {
      const want = expected[`${r.sheet}:${r.row}`];
      if (want === undefined) continue;
      near(previewWeightKg(r, 1), want, 1e-3);
    }
    const acc = res.rows.filter((r) => r.kind === "ACC");
    near(previewWeightKg(acc[0], 84), 9.744);
  });

  it("keeps the assembly, POS and qty per set", async () => {
    const res = parseExcelParts(await readExcelSheets(new Uint8Array(readFileSync(TEMPLATE))));
    const first = res.rows[0];
    expect([first.assembly, first.sets, first.pos, first.qtyPerSet]).toEqual(["EJ1-2350-2350", 1, "1", 6]);
    expect(setsForAssembly(res.rows, "EJ5-4500")).toBe(6);
  });
});

describe("shapes", () => {
  const blank = { length: null, width: null, d1: null, d2: null, a: null, b: null, height: null, height2: null, radius: null, angle: null, definedBy: "", value: null, rightTrap: false, hole: null, cutouts: null, areaOverride: null };
  const area = (shape: Parameters<typeof shapeToPart>[0], s: Partial<typeof blank>, thk = 10) => {
    const r = shapeToPart(shape, thk, { ...blank, ...s });
    if (r.problem) throw new Error(r.problem);
    const b = r.body;
    const f = b.areaFormula ?? (b.partType === "PLATE" ? "width*length-(" + ((b.geometry.cutoffFormula as string) || "0") + ")" : "PI()*((d1+d2)/2)*sqrt(height^2+((d1-d2)/2)^2)");
    const g = b.geometry as Record<string, number>;
    return evalFormula(f, { width: g.width, length: g.length, d1: g.d1, d2: g.d2, height: g.height, thk, qty: 1 });
  };
  it("computes each area like the 'Add part by dimensions' dialog", () => {
    near(area("Rectangle", { length: 2000, width: 500 }), 1);
    near(area("Triangle", { a: 200, b: 150, angle: 90 }), 0.015);
    near(area("Trapezoid", { a: 300, b: 150, height: 200 }), 0.045);
    near(area("Circle", { d1: 400, hole: 120 }), (Math.PI * 0.4 ** 2) / 4 - (Math.PI * 0.12 ** 2) / 4);
    near(area("Cylinder", { d1: 800, height: 1000 }), Math.PI * 0.8 * 1);
    near(area("Cone", { d1: 600, d2: 300, height: 400 }), 0.603940036466998);
    near(area("Cone", { d1: 600, height: 400 }), Math.PI * Math.hypot(0.4, 0.3) * 0.3);
    near(area("Cylinder part", { radius: 2398, height: 147, definedBy: "Angle", value: 90 }), 0.553715129973162);
    near(area("Arc", { radius: 500, width: 100, angle: 90 }), 0.0863937979737193);
    near(area("Rectangle", { length: 1000, width: 1000, hole: 100, cutouts: 0.01 }), 1 - (Math.PI * 0.1 ** 2) / 4 - 0.01);
  });
  it("a truncated cone is the app's CONE type, a pointed one a plate", () => {
    const t = shapeToPart("Cone", 8, { ...blank, d1: 600, d2: 300, height: 400 });
    const p = shapeToPart("Cone", 8, { ...blank, d1: 600, height: 400 });
    expect(t.body?.partType).toBe("CONE");
    expect(p.body?.partType).toBe("PLATE");
  });
  it("arc length of a cylinder part by angle, arc, chord and slope", () => {
    near(cylPartArcMm({ radius: 1000, height: 100, height2: null, definedBy: "Angle", value: 90 })!, (Math.PI * 1000) / 2);
    near(cylPartArcMm({ radius: 1000, height: 100, height2: null, definedBy: "Arc", value: 500 })!, 500);
    near(cylPartArcMm({ radius: 1000, height: 100, height2: null, definedBy: "Chord", value: 2000 })!, Math.PI * 1000);
    near(cylPartArcMm({ radius: 1000, height: 100, height2: 200, definedBy: "Slope", value: 45 })!, 100, 1e-6);
    expect(cylPartArcMm({ radius: 1000, height: 100, height2: null, definedBy: "Slope", value: 45 })).toBeNull();
    expect(cylPartArcMm({ radius: 1000, height: 100, height2: null, definedBy: "Chord", value: 2500 })).toBeNull();
  });
  it("says what is missing", () => {
    expect(shapeToPart("Rectangle", 10, { ...blank, length: 100 }).problem).toMatch(/Length and Width/);
    expect(shapeToPart("Rectangle", null, { ...blank, length: 100, width: 100 }).problem).toBe("Thk missing");
    expect(shapeToPart("Cone", 10, { ...blank, d1: 300, d2: 400, height: 100 }).problem).toMatch(/smaller than D1/);
    expect(shapeToPart("Rectangle", 10, { ...blank, length: 2, width: 1.5 }).problem).toMatch(/metres/);
  });
});

describe("parseExcelParts", () => {
  const head2d = ["Assembly", "Sets", "POS", "Part No. / Description", "Shape\n(pick)", "Material", "Qty / set", "Side", "Paint sides", "Scope", "Work Order", "Thk (mm)\nall", "Length (mm)\nRect", "Width (mm)\nRect"];
  const sheet = (rows: (string | number | null)[][]): ExcelSheetData[] => [{ name: "2D Parts", rows: [["title"], [], [], head2d, ...rows] }];
  it("skips empty rows, flags problems with sheet and row number, and warns about two Sets for one assembly", () => {
    const res = parseExcelParts(sheet([
      ["A1", 2, "1", "Base plate", "Rectangle", "S235", 4, null, null, "Scope 1", "WO-1", 10, 300, 200],
      [null, null, null, null, null, null, null, null, null, null, null, null, null, null],
      ["A1", 3, "2", "Side plate", "Rectangle", "S235", 1, null, null, null, null, null, 300, 200],
      ["A1", 3, "3", "Hole plate", "Hexagon", null, 1, null, null, null, null, 10, 300, 200],
    ]));
    expect(res.rows).toHaveLength(3);
    expect(res.rows[0].problem).toBeNull();
    expect(res.rows[1]).toMatchObject({ row: 7, problem: "Thk missing" });
    expect(res.rows[2].problem).toBe('Unknown shape "Hexagon"');
    expect(res.warnings.join(" ")).toMatch(/different Sets/);
    expect(res.rows[0]).toMatchObject({ scope: "Scope 1", workOrder: "WO-1", assembly: "A1" });
  });
  it("refuses a formula that Excel never calculated", () => {
    const res = parseExcelParts(sheet([["", null, "1", "Plate", "Rectangle", null, 1, null, null, null, null, 10, "#NOVALUE", 200]]));
    expect(res.rows[0].problem).toMatch(/no stored value/);
  });
  describe("kg / m and paint area of a Hot Rolled profile (formulas in the template that read its Sections sheet)", () => {
    const lib = buildSectionLibrary([]);
    const lookup = (name: string) => findSection(lib, name);
    const head1d = ["Assembly", "Sets", "POS", "Part No. / Description", "Type\n(pick)", "Material", "Qty / set", "Side", "Paint sides", "Scope", "Work Order", "Profile\nHot Rolled", "Length (mm)\nboth", "kg / m\nHot Rolled", "Paint area (m\u00b2/m)\nHot Rolled"];
    const sheet1d = (rows: (string | number | null)[][]): ExcelSheetData[] => [{ name: "1D Parts", rows: [["title"], [], [], head1d, ...rows] }];
    const row = (profile: string, kg: string | number | null, paint: string | number | null) => ["A1", 1, "1", "Column", "Hot Rolled", "S235", 2, null, null, null, null, profile, 3000, kg, paint];

    it("uses the stored kg / m and paint area when the formulas were calculated", () => {
      const res = parseExcelParts(sheet1d([row("HEB 160", 42.6, 0.9182)]), lookup);
      expect(res.rows[0].problem).toBeNull();
      expect(res.rows[0].body?.geometry).toMatchObject({ profile: "HEB 160", weightPerMeter: 42.6, paintAreaPerMeter: 0.9182 });
    });
    it("a formula Excel stored as empty is read as empty and the section library of the app fills it in", () => {
      const res = parseExcelParts(sheet1d([row("HEB 160", "#NOVALUE", "#NOVALUE")]), lookup);
      expect(res.rows[0].problem).toBeNull();
      expect(res.rows[0].body?.geometry).toMatchObject({ weightPerMeter: 42.6, paintAreaPerMeter: 0.9182 });
    });
    it("a profile that is nowhere gets the kg / m message, not 'no stored value'", () => {
      const res = parseExcelParts(sheet1d([row("My own profile", "#NOVALUE", "#NOVALUE")]), lookup);
      expect(res.rows[0].problem).toMatch(/kg \/ m/);
      expect(res.rows[0].problem).not.toMatch(/no stored value/);
      // the person types its kg / m: it is used, the paint area stays empty
      const typed = parseExcelParts(sheet1d([row("My own profile", 7.5, "#NOVALUE")]), lookup);
      expect(typed.rows[0].problem).toBeNull();
      expect(typed.rows[0].body?.geometry).toMatchObject({ weightPerMeter: 7.5, paintAreaPerMeter: null });
    });
    it("a real Excel error in the kg / m column is still reported", () => {
      expect(parseExcelParts(sheet1d([row("HEB 160", "#N/A", null)]), lookup).rows[0].problem).toMatch(/Excel shows #N\/A/);
    });
  });
  it("warns when it finds none of the sheets", () => {
    expect(parseExcelParts([{ name: "Sheet1", rows: [] }]).warnings[0]).toMatch(/No "2D Parts"/);
  });
});
