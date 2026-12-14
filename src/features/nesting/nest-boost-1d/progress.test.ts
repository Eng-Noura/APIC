import { describe, expect, it } from "vitest";
import { runOptimize1D, runOptimize1DAsync, type Piece1D, type Settings1D, type Source1D } from "./engine";

const S: Settings1D = {
  kerf: 3, leftTrim: 0, rightTrim: 0, gripping: 0, minimizeLayoutCount: false, maxPartsInLayout: 0,
  maxDistinctLengthsInLayout: 0, minLengthDiffInLayout: 0, remnantMinLength: 300, restrictedRestFrom: 0, restrictedRestTo: 0,
};
const piece = (id: number, length: number, qty: number): Piece1D => ({ id, sn: id, name: `p${id}`, profile: "HEB 160", material: "", length, qty });
const src = (id: number, length: number): Source1D => ({ id, sn: id, profile: "HEB 160", material: "", length, qty: null, cost: 0 });

describe("1D optimiser with progress", () => {
  const pieces = [piece(1, 1000, 300), piece(2, 954, 200)];
  const sources = [src(1, 12000)];

  it("gives the same result as the plain run and reports growing progress", async () => {
    const seen: number[] = [];
    const a = await runOptimize1DAsync(pieces, sources, S, { onProgress: (f) => seen.push(f) });
    const b = runOptimize1D(pieces, sources, S);
    expect(a.layouts.map((l) => [l.repeat, l.bars[0].cuts.length])).toEqual(b.layouts.map((l) => [l.repeat, l.bars[0].cuts.length]));
    expect(a.skip).toEqual(b.skip);
    expect(seen.length).toBeGreaterThan(2);
    expect([...seen].sort((x, y) => x - y)).toEqual(seen);
    expect(seen[seen.length - 1]).toBe(1);
  });

  it("Stop keeps what is cut and reports the rest as not cut", async () => {
    let stop = false;
    const r = await runOptimize1DAsync(pieces, sources, S, { onProgress: (f) => { if (f > 0.2) stop = true; }, shouldStop: () => stop });
    const cut = r.layouts.reduce((n, l) => n + l.repeat * l.bars[0].cuts.length, 0);
    expect(cut).toBeGreaterThan(0);
    expect(cut).toBeLessThan(500);
    expect(r.skip.some((m) => /not cut yet/.test(m))).toBe(true);
  });
});
