import { describe, expect, it } from "vitest";
import { copyGroup } from "./duplicate";
import type { Group } from "./engine";

const g = (over: Partial<Group> = {}): Group => ({ id: 1, sn: 1, name: "Plate A", qty: 4, th: 10, material: "S235", outer: [[0, 0], [100, 0], [100, 50], [0, 50]], holes: [], w: 100, h: 50, area: 5000, per: 300, partId: "p1", shape: { kind: "rect", w: 100, h: 50 }, ...over });

describe("copyGroup", () => {
  it("is not linked to the original's Part List part and has its own name", () => {
    const c = copyGroup(g(), 2, 2, ["Plate A"]);
    expect(c.partId).toBeUndefined();
    expect(c.name).toBe("Plate A (copy)");
    expect(c).toMatchObject({ id: 2, sn: 2, qty: 4, th: 10, material: "S235", w: 100, h: 50 });
  });
  it("numbers further copies and never repeats a name", () => {
    expect(copyGroup(g(), 3, 3, ["Plate A", "Plate A (copy)"]).name).toBe("Plate A (copy 2)");
    expect(copyGroup(g({ name: "Plate A (copy)" }), 4, 4, ["Plate A", "Plate A (copy)", "Plate A (copy 2)"]).name).toBe("Plate A (copy 3)");
  });
  it("shares no arrays or shape with the original", () => {
    const a = g({ holes: [[[1, 1], [2, 2], [3, 1]]] });
    const c = copyGroup(a, 2, 2, []);
    expect(c.outer).not.toBe(a.outer);
    expect(c.outer[0]).not.toBe(a.outer[0]);
    expect(c.holes[0]).not.toBe(a.holes[0]);
    expect(c.shape).not.toBe(a.shape);
    c.outer[0][0] = 999;
    expect(a.outer[0][0]).toBe(0);
  });
});
