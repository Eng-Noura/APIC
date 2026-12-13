// What shape is a part's outline? Read once, when the DXF is uploaded, from the outer contour (mm).
//
//   CIRCLE     all points of the outline are the same distance from the centre         -> { d }
//   RECTANGLE  after dropping points on a straight line: 4 corners, all 90 deg,
//              opposite sides equal (works for a tilted rectangle too: sides are measured, not the bbox) -> { w, h }  (w = longer side)
//   COMPLEX    anything else                                                           -> no dims
//
// Holes never change the kind: a plate with 4 bolt holes is still a RECTANGLE (the count is dxfHoleCount).

import { loopAsCircle, type DxfPt } from "./dxf-out";

export type ShapeKind = "CIRCLE" | "RECTANGLE" | "COMPLEX";
export interface Shape { kind: ShapeKind; dims: { d: number } | { w: number; h: number } | null }

const REL_TOL = 0.002; // 0.2 % of the size (same tolerance the circle check has always used)

const round = (n: number) => Math.round(n * 1000) / 1000;

/** The corners of a closed loop: points that sit on the straight line between their neighbours are dropped. */
function corners(loop: DxfPt[], size: number): DxfPt[] {
  let pts = loop.slice();
  const first = pts[0], last = pts[pts.length - 1];
  if (pts.length > 1 && first[0] === last[0] && first[1] === last[1]) pts = pts.slice(0, -1); // closing point repeated
  const out: DxfPt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const lenAB = Math.hypot(b[0] - a[0], b[1] - a[1]), lenBC = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (lenAB === 0 || lenBC === 0) continue; // a repeated point
    // distance of b from the line a-c is cross / |a-c|; below the tolerance it is not a corner
    const ac = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (ac > 0 && Math.abs(cross) / ac <= size * REL_TOL) continue;
    out.push(b);
  }
  return out;
}

export function detectShape(outer: { x: number; y: number }[] | null | undefined): Shape {
  if (!outer || outer.length < 3) return { kind: "COMPLEX", dims: null };
  const loop: DxfPt[] = outer.map((p) => [p.x, p.y]);

  const circle = loopAsCircle(loop);
  if (circle) return { kind: "CIRCLE", dims: { d: round(circle.r * 2) } };

  const xs = loop.map((p) => p[0]), ys = loop.map((p) => p[1]);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const c = corners(loop, size);
  if (c.length === 4) {
    const side = (i: number) => Math.hypot(c[(i + 1) % 4][0] - c[i][0], c[(i + 1) % 4][1] - c[i][1]);
    const [s0, s1, s2, s3] = [side(0), side(1), side(2), side(3)];
    const square = [0, 1, 2, 3].every((i) => {
      const a = c[i], b = c[(i + 1) % 4], d = c[(i + 2) % 4];
      const dot = (b[0] - a[0]) * (d[0] - b[0]) + (b[1] - a[1]) * (d[1] - b[1]);
      return Math.abs(dot) <= side(i) * side((i + 1) % 4) * 0.01; // within ~0.6 deg of a right angle
    });
    const tol = size * REL_TOL;
    if (square && Math.abs(s0 - s2) <= tol && Math.abs(s1 - s3) <= tol) {
      const w = (s0 + s2) / 2, h = (s1 + s3) / 2;
      return { kind: "RECTANGLE", dims: { w: round(Math.max(w, h)), h: round(Math.min(w, h)) } };
    }
  }
  return { kind: "COMPLEX", dims: null };
}
