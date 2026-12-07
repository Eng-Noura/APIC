import { describe, it, expect } from "vitest";
import { maxBarOfLot, splitLongLength, type Source1D } from "./engine";

const src = (id: number, profile: string, length: number, qty: number | null, material = ""): Source1D => ({ id, sn: id, profile, material, length, qty, cost: 0 });

describe("longest bar of a lot (what decides whether a part is shown as segmented)", () => {
  it("is the longest bar of the same profile and material", () => {
    expect(maxBarOfLot([src(1, "L70", 6000, null), src(2, "L70", 12000, 3), src(3, "IPE200", 15000, null)], "l70", "")).toBe(12000);
  });
  it("ignores bars with a quantity of 0 and gives 0 when there is no bar", () => {
    expect(maxBarOfLot([src(1, "L70", 12000, 0), src(2, "L70", 6000, 2)], "L70", "")).toBe(6000);
    expect(maxBarOfLot([src(1, "L70", 12000, null)], "IPE200", "")).toBe(0);
  });
  it("30 m on 12 m bars gives 12 + 12 + 6, and no bar means no split", () => {
    expect(splitLongLength(30000, maxBarOfLot([src(1, "L70", 12000, null)], "L70", ""))).toEqual([12000, 12000, 6000]);
    expect(splitLongLength(30000, 0)).toEqual([30000]);
  });
});
