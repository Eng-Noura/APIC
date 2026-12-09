import { describe, expect, it } from "vitest";
import { describeSend, sendImportedToNesting } from "./send-imported-to-nesting";
import { plainRectangleMm, isNestable } from "@/features/nesting/part-routing";
import { isNestPartFromPartList, partListLabelSet } from "./nest-parts";

const plate = (geometry: Record<string, unknown>, areaFormula: string | null = null) =>
  ({ id: "p1", description: "PL 260 x 260 x 10", partType: "PLATE", geometry, areaFormula });

describe("send imported parts to nesting", () => {
  it("a plain Length x Width plate is a rectangle in mm", () => {
    expect(plainRectangleMm(plate({ length: 0.26, width: 0.26 }))).toEqual({ l: 260, w: 260 });
    expect(plainRectangleMm(plate({ length: 1.5, width: 1.384 }))).toEqual({ l: 1500, w: 1384 });
  });
  it("plates with cut-outs or a typed area are not guessed", () => {
    expect(plainRectangleMm(plate({ length: 1, width: 1, cutoffFormula: "0.01+0.02" }))).toBeNull();
    expect(plainRectangleMm(plate({ length: 1, width: 1 }, "0.5"))).toBeNull();
  });
  it("the default width*length formula still counts as a rectangle", () => {
    expect(plainRectangleMm(plate({ length: 0.26, width: 0.26 }, "width*length"))).toEqual({ l: 260, w: 260 });
    expect(plainRectangleMm(plate({ length: 0.26, width: 0.26 }, " Length * Width "))).toEqual({ l: 260, w: 260 });
    expect(plainRectangleMm(plate({ length: 1, width: 1 }, "width*length/2"))).toBeNull();
    expect(plainRectangleMm(plate({ length: 1, width: 1, cutoffFormula: "0.1" }, "width*length-(0.1)"))).toBeNull();
  });
  it("a rectangular plate without a DXF is nestable", () => {
    const row = { ...plate({ length: 0.26, width: 0.26 }), qty: 28, dxf: null } as never;
    expect(isNestable(row)).toBe(true);
    expect(isNestable({ ...(row as object), geometry: { length: 1, width: 1, cutoffFormula: "1" } } as never)).toBe(false);
  });
  it("queues rectangles to 2D and bars to 1D, without any DXF", async () => {
    const calls: [string[], string][] = [];
    const r = await sendImportedToNesting(
      [plate({ length: 1, width: 0.5 }), { id: "b", description: "IPE", partType: "HOT_ROLLED", geometry: { length: 6 }, areaFormula: null },
       { id: "t", description: "tri", partType: "PLATE", geometry: { length: 1, width: 1 }, areaFormula: "0.5" }],
      (ids, kind) => calls.push([ids, kind]),
    );
    expect(calls).toEqual([[["p1"], "2D"], [["b"], "1D"]]);
    expect(r).toEqual({ to2D: 1, to1D: 1, needsDxf: 1 });
  });
  it("describes what was sent", () => {
    expect(describeSend({ to2D: 2, to1D: 1, needsDxf: 1 })).toBe("Sent: 2 plate(s) → 2D Nesting, 1 part(s) → 1D Nesting · 1 plate(s) need a DXF");
  });
  it("a nest part sent from the Part List is not taken back as a new part", () => {
    const labels = partListLabelSet([{ drawingNumber: "NESTING", parts: [{ itemNo: 1, description: "PL 260 x 260 x 10" }] }]);
    expect(isNestPartFromPartList({ name: "NESTING #1 PL 260 x 260 x 10" }, labels)).toBe(true);
    expect(isNestPartFromPartList({ name: "nesting  #1 pl 260 x 260 x 10 " }, labels)).toBe(true);
    expect(isNestPartFromPartList({ name: "bracket.dxf" }, labels)).toBe(false);
  });
});
