import { describe, expect, it } from "vitest";
import { plainRectangleMm, rectangleDxf, describeSend } from "./send-imported-to-nesting";

const plate = (geometry: Record<string, unknown>, areaFormula: string | null = null) =>
  ({ id: "p1", description: "PL 260 x 260 x 10", partType: "PLATE", geometry, areaFormula });

describe("send imported parts to nesting", () => {
  it("a plain Length x Width plate becomes a rectangle in mm", () => {
    expect(plainRectangleMm(plate({ length: 0.26, width: 0.26 }))).toEqual({ l: 260, w: 260 });
    expect(plainRectangleMm(plate({ length: 1.5, width: 1.384 }))).toEqual({ l: 1500, w: 1384 });
  });
  it("plates with cut-outs or a typed area are not guessed", () => {
    expect(plainRectangleMm(plate({ length: 1, width: 1, cutoffFormula: "0.01+0.02" }))).toBeNull();
    expect(plainRectangleMm(plate({ length: 1, width: 1 }, "0.5"))).toBeNull();
    expect(plainRectangleMm({ ...plate({ length: 1, width: 1 }), partType: "CONE" })).toBeNull();
  });
  it("the DXF has the rectangle's size", () => {
    const dxf = rectangleDxf(260, 130);
    expect(dxf).toContain("POLYLINE");
    expect(dxf).toContain("\n10\n260\n20\n130\n");
  });
  it("describes what was sent", () => {
    expect(describeSend({ to2D: 2, to1D: 1, needsDxf: 1, failed: 0 })).toBe("Sent: 2 plate(s) → 2D Nesting, 1 part(s) → 1D Nesting · 1 plate(s) need a DXF");
  });
});
