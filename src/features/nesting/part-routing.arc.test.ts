import { describe, expect, it } from "vitest";
import { nestShapeOf } from "./part-routing";
import { shapeToPart } from "@/features/takeoff/parts-excel";
import { buildManualShape } from "./nest-boost/engine";

describe("Arc plate without a DXF", () => {
  const input = { radius: 5071, width: 459, angle: 10 } as Parameters<typeof shapeToPart>[2];
  it("keeps its typed-in outline so 2D Nesting can use it", () => {
    const r = shapeToPart("Arc", 20, input);
    expect(r.problem).toBeUndefined();
    const geo = r.body!.geometry as Record<string, unknown>;
    const s = nestShapeOf({ partType: "PLATE", geometry: geo });
    expect(s).toEqual({ kind: "arc", r: 5071, w: 459, angle: 10 });
    const built = buildManualShape(s!);
    expect("error" in built).toBe(false);
  });
  it("a rectangle has none", () => {
    expect(nestShapeOf({ partType: "PLATE", geometry: { width: 0.4, length: 0.6 } })).toBeNull();
  });
});

import { isRodProfile, partTo1DPiece } from "./part-routing";
import { weightPerMeterOf } from "./report/profile-weight";

describe("Rod in the Part List", () => {
  const row = (profile: string) => ({ qty: 4, material: "S235", description: "Rod", partType: "HOT_ROLLED", thicknessMm: null, geometry: { profile, length: 1.5 } }) as unknown as Parameters<typeof partTo1DPiece>[0];
  it("recognises rods, not sections or bare numbers", () => {
    for (const p of ["Ø20", "D20", "R10", "BAR 20", "RB20", "25x25"]) expect(isRodProfile(p), p).toBe(true);
    for (const p of ["IPE 120", "HEA 200", "20", "RHS 100x50x5"]) expect(isRodProfile(p), p).toBe(false);
  });
  it("sends a rod to the 1D tool as a Bar, a section as hot rolled, a flat bar as before", () => {
    expect((partTo1DPiece(row("Ø20")) as { piece: { partType: string } }).piece.partType).toBe("BAR");
    expect((partTo1DPiece(row("IPE 120")) as { piece: { partType: string } }).piece.partType).toBe("HOT_ROLLED");
    expect((partTo1DPiece(row("FB 60x6")) as { piece: { partType: string } }).piece.partType).toBe("FLAT_BAR");
    expect(isRodProfile("FB60x6")).toBe(false);
  });
  it("Ø20 weighs about 2.47 kg/m", () => {
    expect(weightPerMeterOf("BAR", "Ø20")!).toBeCloseTo(2.466, 2);
  });
});

describe("Circle, triangle and trapezoid plates without a DXF", () => {
  const base = { radius: null, angle: null, definedBy: "", value: null, rightTrap: false, hole: null, cutouts: null, areaOverride: null, length: null, width: null, d1: null, d2: null, a: null, b: null, height: null, height2: null };
  const make = (shape: Parameters<typeof shapeToPart>[0], o: Record<string, unknown>) => shapeToPart(shape, 20, { ...base, ...o } as Parameters<typeof shapeToPart>[2]);
  const outline = (r: ReturnType<typeof shapeToPart>) => nestShapeOf({ partType: "PLATE", geometry: r.body!.geometry as Record<string, unknown>, areaFormula: r.body!.areaFormula });

  it("a circle keeps its diameter, and the nest can draw it", () => {
    const s = outline(make("Circle", { d1: 140 }));
    expect(s).toEqual({ kind: "circle", d: 140 });
    expect("error" in buildManualShape(s!)).toBe(false);
  });
  it("a triangle and a trapezoid keep their sizes", () => {
    const t = outline(make("Triangle", { a: 100, b: 80, angle: 60 }));
    expect(t).toEqual({ kind: "triangle", a: 100, b: 80, angle: 60 });
    expect("error" in buildManualShape(t!)).toBe(false);
    expect(outline(make("Trapezoid", { a: 200, b: 100, height: 50, rightTrap: true }))).toEqual({ kind: "trapezoid", a: 200, b: 100, h: 50, right: true });
  });
  it("a round hole is kept; other cut-outs cannot be drawn, so the plate still needs a DXF", () => {
    expect(outline(make("Circle", { d1: 300, hole: 40 }))).toEqual({ kind: "circle", d: 300, hole: 40 });
    expect(outline(make("Circle", { d1: 300, cutouts: 0.001 }))).toBeNull();
  });
  it("a circle saved BEFORE the outline was kept is read back from its area formula", () => {
    const old = make("Circle", { d1: 150 }).body!;
    const geo = { width: (old.geometry as { width: number }).width, length: (old.geometry as { length: number }).length };
    expect(nestShapeOf({ partType: "PLATE", geometry: geo, areaFormula: old.areaFormula })).toEqual({ kind: "circle", d: 150 });
    // a hand-typed formula that only looks similar is not trusted
    expect(nestShapeOf({ partType: "PLATE", geometry: { width: 0.4, length: 0.6 }, areaFormula: "PI()*(0.15/2)^2" })).toBeNull();
  });
  it("an old arc is read back too", () => {
    const old = make("Arc", { radius: 5071, width: 459, angle: 10 }).body!;
    const geo = { width: (old.geometry as { width: number }).width, length: (old.geometry as { length: number }).length };
    const s = nestShapeOf({ partType: "PLATE", geometry: geo, areaFormula: old.areaFormula });
    expect(s).toMatchObject({ kind: "arc", angle: 10 });
    expect((s as { r: number }).r).toBeCloseTo(5071, 3);
  });
});
