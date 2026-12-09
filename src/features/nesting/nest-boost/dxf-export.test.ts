import { describe, expect, it } from "vitest";
import { buildDxf, makeSettings, parseDXF, splitNestLoops, type Group, type Pt, type Sheet } from "./engine";

const S = makeSettings({ W: 6000, H: 1500, mg: 5, gp: 5, cell: 5, ro: 2 });
const rect = (w: number, h: number): Pt[] => [[0, 0], [w, 0], [w, h], [0, h]];
const mk = (id: number, sn: number, th: number, w: number, h: number): Group => ({ id, sn, name: "p", qty: 1, th, material: "", outer: rect(w, h), holes: [], w, h, area: w * h, per: 2 * (w + h) });
const sheet = (th: number, g: Group, n: number): Sheet => ({ items: Array.from({ length: n }, (_, i) => ({ g, rot: 0, x: 10 + i * (g.w + 10), y: 10 })), th, material: "", used: 0, W: 2000, H: 600 });

describe("nest DXF export", () => {
  const a = mk(0, 1, 5, 500, 50), b = mk(1, 2, 6, 400, 300);
  const sheets = [sheet(6, b, 2), sheet(5, a, 3), sheet(6, b, 1), sheet(6, b, 1), sheet(6, b, 1)];
  const dxf = buildDxf(sheets, S);

  it("writes a heading for every thickness and keeps the original sheet numbers", () => {
    expect(dxf).toContain("5 mm | No material | 1 sheet | 3 pcs");
    expect(dxf).toContain("6 mm | No material | 4 sheets | 5 pcs");
    expect(dxf).toContain("Sheet 2 | Material: - | thk: 5 mm");
  });
  it("labels each part with its number and size, and gives each part number its own colour", () => {
    expect(dxf).toContain("#1 500x50");
    expect(dxf).toContain("#2 400x300");
    const colourBefore = (label: string) => { const k = dxf.indexOf(label); return dxf.slice(0, k).split("\n62\n").pop()!.split("\n")[0]; };
    expect(colourBefore("#1 500x50")).not.toBe(colourBefore("#2 400x300"));
  });
  it("still re-imports as the same sheets, and the labels are not read as quantity / thickness notes", () => {
    const r = parseDXF(dxf);
    expect(r.labels.every((l) => l.th !== undefined && l.qty === undefined)).toBe(true);
    const nest = splitNestLoops(r.loops, 1);
    expect(nest.sheets).toHaveLength(5);
    expect(nest.stray).toBe(0);
    expect(nest.sheets.reduce((n, x) => n + x.parts.length, 0)).toBe(8);
  });

  it("adds a BOM table (size, qty, colour, weight, area) and a raw-material sources table, and still re-imports", () => {
    const withBom = buildDxf(sheets, S, { bom: true, groups: [a, b] });
    expect(withBom).toContain("BOM - PARTS");
    expect(withBom).toContain("RAW MATERIAL SOURCES");
    expect(withBom).toContain("500 x 50");
    expect(withBom).toContain("Green"); // part #1 = first AutoCAD colour (3)
    expect(withBom).toContain("Wt tot kg");
    expect(withBom).toContain("TOTAL");
    const nest = splitNestLoops(parseDXF(withBom).loops, 1);
    expect(nest.sheets).toHaveLength(5);
    expect(nest.stray).toBe(0);
    expect(parseDXF(withBom).labels.every((l) => l.qty === undefined)).toBe(true);
    expect(withBom).toContain("0\nLINE\n8\nBOM_TABLE"); // real grid lines, on their own layer
    expect(parseDXF(withBom).loops).toHaveLength(parseDXF(buildDxf(sheets, S)).loops.length);
  });
  it("is unchanged without the bom option", () => {
    expect(buildDxf(sheets, S)).not.toContain("BOM - PARTS");
  });
});
