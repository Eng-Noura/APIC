import { describe, expect, it } from "vitest";
import { sourcesFromMaterialLines, sourcesFromRawRows1D } from "./from-nesting";
import { rawRows1D } from "@/features/nesting/report/report-1d";
import { runOptimize1D, type Piece1D, type Settings1D, type Source1D } from "@/features/nesting/nest-boost-1d/engine";
import type { MaterialRequestLine } from "@/features/nesting/nest-boost/material-requests";

const line = (o: Partial<MaterialRequestLine>): MaterialRequestLine => ({
  code: "NEST-20-ANY-1500x6000", description: "Steel plate 20 mm", spec: "1500 × 6000 mm sheet", sheets: 4,
  widthMm: 1500, heightMm: 6000, thicknessMm: 20, material: "", sheetKg: 5652, partsKg: 2968.3, scrapKg: 2683.7, scrapPct: 47.5,
  exactPieces: 10, approxPieces: 0, ...o,
});

describe("sourcesFromMaterialLines", () => {
  it("maps a request line to buy / used figures", () => {
    const { sources, unweighable } = sourcesFromMaterialLines([line({})]);
    expect(unweighable).toBe(0);
    expect(sources[0]).toMatchObject({ key: "NEST-20-ANY-1500x6000", material: "Steel", buyQty: 4, buyWeightKg: 5652, usedWeightKg: 2968.3, lengthMm: 6000 });
    expect(sources[0].buyAreaSqm).toBeCloseTo(36, 6);
    expect(sources[0].usedAreaSqm).toBeCloseTo(2968.3 / (20 * 7.85), 6);
  });

  it("skips lines with no thickness instead of treating them as 0 kg", () => {
    const r = sourcesFromMaterialLines([line({ thicknessMm: 0, sheetKg: null, partsKg: null, scrapKg: null }), line({})]);
    expect(r.sources).toHaveLength(1);
    expect(r.unweighable).toBe(1);
  });
});

describe("sourcesFromRawRows1D", () => {
  const S: Settings1D = {
    kerf: 0, leftTrim: 0, rightTrim: 0, gripping: 0, minimizeLayoutCount: false, maxPartsInLayout: 0,
    maxDistinctLengthsInLayout: 0, minLengthDiffInLayout: 0, remnantMinLength: 300, restrictedRestFrom: 0, restrictedRestTo: 0,
  };
  const piece = (id: number, profile: string, length: number, qty: number): Piece1D => ({ id, sn: id, name: `p${id}`, profile, material: "", length, qty });
  const src = (id: number, profile: string, length: number): Source1D => ({ id, sn: id, profile, material: "", length, qty: null, cost: 0 });

  it("one source per profile + bar length, weighed with the profile's kg per metre", () => {
    const pieces = [piece(1, "HEB 160", 6000, 4), piece(2, "UPN 100", 3000, 2)];
    const res = runOptimize1D(pieces, [src(1, "HEB 160", 12000), src(2, "UPN 100", 12000)], S);
    const { sources, unweighable } = sourcesFromRawRows1D(rawRows1D(res, S, undefined, []));
    expect(unweighable).toBe(0);
    const heb = sources.find((x) => x.profile === "HEB 160")!;
    expect(heb).toMatchObject({ kind: "1D", buyQty: 2, widthMm: 12000, lengthMm: 0, thicknessMm: 0 });
    expect(heb.buyWeightKg).toBeCloseTo(2 * 12 * heb.kgPerM!, 1);
    expect(heb.usedWeightKg).toBeCloseTo(4 * 6 * heb.kgPerM!, 1);
    expect(sources.find((x) => x.profile === "UPN 100")!.kgPerM).toBeCloseTo(10.6, 6);
  });

  it("a profile with an unknown weight per metre is left out and counted", () => {
    const res = runOptimize1D([piece(1, "MYSTERY 99", 1000, 2)], [src(1, "MYSTERY 99", 6000)], S);
    const r = sourcesFromRawRows1D(rawRows1D(res, S, undefined, []));
    expect(r.sources).toHaveLength(0);
    expect(r.unweighable).toBe(1);
  });
});
