/**
 * Region → engine `Group` shape.
 *
 * The nesting engine works on polygons whose bounding box starts at (0,0), with
 * `area` = outer − holes and `per` = outer + holes perimeters (see `extractParts` in
 * nest-boost/engine.ts). This follows the same conventions so a segment converted here
 * behaves exactly like an imported part.
 */
import { flattenLoop, regionArea } from "./geometry";
import type { Loop, Pt, Region } from "./types";

export interface GroupShape {
  outer: Pt[];
  holes: Pt[][];
  /** Bounding-box size of the polygon (arc extremes are included, so it equals the true size). */
  w: number;
  h: number;
  /** Polygon area (outer − holes), same convention as the engine. */
  area: number;
  /** Polygon perimeter (outer + holes), same convention as the engine. */
  per: number;
  /** Exact area from the arcs/lines, for reporting. */
  exactArea: number;
  /** Where the polygon's (0,0) sits in the region's own coordinates. */
  origin: Pt;
}

const polyArea = (pts: Pt[]) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += (x1 * y2 - x2 * y1) / 2;
  }
  return Math.abs(a);
};
const polyPer = (pts: Pt[]) => pts.reduce((s, p, i) => s + Math.hypot(pts[(i + 1) % pts.length][0] - p[0], pts[(i + 1) % pts.length][1] - p[1]), 0);

const hull = (pts: Pt[]): Pt[] => {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  const up: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
};

/**
 * Rotation (radians, counter-clockwise) that puts a piece in its smallest bounding box, long side along X:
 * a curved piece cut out of a cone / ring then reads e.g. 4208 x 753 instead of the size it had in the original's frame.
 * 0 when the piece is already axis-aligned (a plain rectangle is never turned).
 */
export function minBoxAngle(outer: Pt[]): number {
  const h = hull(outer);
  if (h.length < 3) return 0;
  const box = (ang: number) => {
    const c = Math.cos(ang), s = Math.sin(ang);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of h) { const u = x * c - y * s, v = x * s + y * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    return { w: x1 - x0, h: y1 - y0 };
  };
  const a0 = box(0);
  let best = 0, bestArea = a0.w * a0.h;
  for (let i = 0; i < h.length; i++) {
    const p = h[i], q = h[(i + 1) % h.length];
    const ang = -Math.atan2(q[1] - p[1], q[0] - p[0]); // rotating by this makes the edge horizontal
    const b = box(ang);
    if (b.w * b.h < bestArea * (1 - 1e-9)) { best = ang; bestArea = b.w * b.h; }
  }
  if (Math.abs(best) < 1e-9) return 0;
  const b = box(best);
  if (b.h > b.w) best += Math.PI / 2; // long side along X
  return best;
}

const rotPt = (p: Pt, c: number, s: number): Pt => [p[0] * c - p[1] * s, p[0] * s + p[1] * c];
const rotLoop = (loop: Loop, ang: number): Loop => {
  const c = Math.cos(ang), s = Math.sin(ang);
  return loop.map((e) => ({ a: rotPt(e.a, c, s), b: rotPt(e.b, c, s), ...(e.arc ? { arc: { ...e.arc, c: rotPt(e.arc.c, c, s), a0: e.arc.a0 + ang } } : {}) }));
};
/** The region turned by `ang` radians about the origin (arcs keep their radius and sweep). */
export const rotateRegion = (region: Region, ang: number): Region =>
  ang === 0 ? region : { outer: rotLoop(region.outer, ang), holes: region.holes.map((h) => rotLoop(h, ang)) };

/** The region in its smallest bounding box (see minBoxAngle). `region` itself when it is already aligned. */
export function alignRegion(region: Region, tol = 0.1): Region {
  return rotateRegion(region, minBoxAngle(flattenLoop(region.outer, tol, { extremes: true })));
}

/** Tessellates arcs to `tol` mm (chord deviation) and moves the outline to the origin. */
export function regionToGroupShape(region: Region, tol = 0.1): GroupShape {
  const outer = flattenLoop(region.outer, tol, { extremes: true });
  const holes = region.holes.map((h) => flattenLoop(h, tol, { extremes: true }));
  const mx = Math.min(...outer.map((p) => p[0]));
  const my = Math.min(...outer.map((p) => p[1]));
  const mv = (r: Pt[]) => r.map((p) => [p[0] - mx, p[1] - my] as Pt);
  const o = mv(outer);
  const hs = holes.map(mv);
  return {
    outer: o,
    holes: hs,
    w: Math.max(...o.map((p) => p[0])),
    h: Math.max(...o.map((p) => p[1])),
    area: polyArea(o) - hs.reduce((s, h) => s + polyArea(h), 0),
    per: polyPer(o) + hs.reduce((s, h) => s + polyPer(h), 0),
    exactArea: regionArea(region),
    origin: [mx, my],
  };
}
