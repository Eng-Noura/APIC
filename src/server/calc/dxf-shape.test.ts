import { describe, it, expect } from "vitest";
import { detectShape } from "./dxf-shape";

const P = (x: number, y: number) => ({ x, y });
const rect = (w: number, h: number) => [P(0, 0), P(w, 0), P(w, h), P(0, h)];
const circle = (r: number, n = 64) => Array.from({ length: n }, (_, i) => P(r * Math.cos((2 * Math.PI * i) / n), r * Math.sin((2 * Math.PI * i) / n)));

describe("detectShape", () => {
  it("circle", () => expect(detectShape(circle(150))).toEqual({ kind: "CIRCLE", dims: { d: 300 } }));
  it("rectangle, longer side first", () => expect(detectShape(rect(200, 500))).toEqual({ kind: "RECTANGLE", dims: { w: 500, h: 200 } }));
  it("rectangle with extra points on the sides", () => {
    expect(detectShape([P(0, 0), P(100, 0), P(200, 0), P(200, 150), P(200, 300), P(0, 300)])).toEqual({ kind: "RECTANGLE", dims: { w: 300, h: 200 } });
  });
  it("closing point repeated", () => expect(detectShape([...rect(100, 50), P(0, 0)]).kind).toBe("RECTANGLE"));
  it("tilted rectangle (bbox is not the size)", () => {
    const a = Math.PI / 6, rot = (p: { x: number; y: number }) => P(p.x * Math.cos(a) - p.y * Math.sin(a), p.x * Math.sin(a) + p.y * Math.cos(a));
    expect(detectShape(rect(400, 100).map(rot))).toEqual({ kind: "RECTANGLE", dims: { w: 400, h: 100 } });
  });
  it("parallelogram is complex", () => expect(detectShape([P(0, 0), P(100, 0), P(130, 50), P(30, 50)]).kind).toBe("COMPLEX"));
  it("trapezoid is complex", () => expect(detectShape([P(0, 0), P(100, 0), P(80, 50), P(20, 50)]).kind).toBe("COMPLEX"));
  it("L shape is complex", () => expect(detectShape([P(0, 0), P(100, 0), P(100, 40), P(40, 40), P(40, 100), P(0, 100)]).kind).toBe("COMPLEX"));
  it("rounded-corner rectangle is complex", () => {
    const pts = [P(10, 0), P(90, 0), P(98, 2), P(100, 10), P(100, 40), P(98, 48), P(90, 50), P(10, 50), P(2, 48), P(0, 40), P(0, 10), P(2, 2)];
    expect(detectShape(pts).kind).toBe("COMPLEX");
  });
  it("no outline", () => { expect(detectShape(null).kind).toBe("COMPLEX"); expect(detectShape([]).dims).toBeNull(); });
});
