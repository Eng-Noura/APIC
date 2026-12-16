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
