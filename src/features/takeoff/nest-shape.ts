// The typed-in outline (mm) of a non-rectangular plate. The Part List keeps only a bounding size and an area formula for such a plate,
// which is not enough to draw it, so a plate without a DXF used to stay "needs a DXF" and never reach 2D Nesting. This keeps the numbers
// the person typed (geometry.nestShape), so the nest can draw the real outline. Pure: no React, no database.

export type NestShape =
  | { kind: "circle"; d: number; hole?: number }
  | { kind: "triangle"; a: number; b: number; angle: number; hole?: number }
  | { kind: "trapezoid"; a: number; b: number; h: number; right?: boolean; hole?: number }
  | { kind: "arc"; r: number; w: number; angle: number; hole?: number };

const num = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const pos = (v: unknown) => num(v) > 0;

/** Checks a stored shape and returns it clean, or null when it is not usable. */
export function cleanNestShape(raw: unknown): NestShape | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const hole = pos(s.hole) ? { hole: num(s.hole) } : {};
  switch (s.kind) {
    case "circle": return pos(s.d) ? { kind: "circle", d: num(s.d), ...hole } : null;
    case "triangle": return pos(s.a) && pos(s.b) && num(s.angle) > 0 && num(s.angle) < 180 ? { kind: "triangle", a: num(s.a), b: num(s.b), angle: num(s.angle), ...hole } : null;
    case "trapezoid": return pos(s.a) && pos(s.b) && pos(s.h) ? { kind: "trapezoid", a: num(s.a), b: num(s.b), h: num(s.h), ...(s.right ? { right: true } : {}), ...hole } : null;
    case "arc": return num(s.r) >= 0 && pos(s.w) && num(s.angle) > 0 && num(s.angle) <= 360 ? { kind: "arc", r: num(s.r), w: num(s.w), angle: num(s.angle), ...hole } : null;
    default: return null;
  }
}

interface InputLike { d1: number | null; a: number | null; b: number | null; height: number | null; radius: number | null; angle: number | null; width: number | null; rightTrap: boolean; hole: number | null; cutouts: number | null }

/** The outline to remember for a row of the 2D sheet (mm), or null: other cut-outs cannot be drawn, so such a plate keeps needing a DXF. */
export function nestShapeFromInput(shape: string, s: InputLike): NestShape | null {
  if (s.cutouts && s.cutouts > 0) return null;
  const hole = s.hole && s.hole > 0 ? { hole: s.hole } : {};
  switch (shape) {
    case "Circle": return cleanNestShape({ kind: "circle", d: s.d1, ...hole });
    case "Triangle": return cleanNestShape({ kind: "triangle", a: s.a, b: s.b, angle: s.angle, ...hole });
    case "Trapezoid": return cleanNestShape({ kind: "trapezoid", a: s.a, b: s.b, h: s.height, right: s.rightTrap, ...hole });
    case "Arc": return cleanNestShape({ kind: "arc", r: s.radius, w: s.width, angle: s.angle, ...hole });
    default: return null;
  }
}

const NUM = "(\\d*\\.?\\d+(?:e-?\\d+)?)";
const CIRCLE_RE = new RegExp(`^PI\\(\\)\\*\\(${NUM}/2\\)\\^2$`, "i");
const ARC_RE = new RegExp(`^${NUM}/360\\*PI\\(\\)\\*\\(\\(${NUM}\\+${NUM}\\)\\^2-${NUM}\\^2\\)$`, "i");

/**
 * Parts saved before the outline was kept: a plain circle or arc can still be read back from its own area formula
 * (the only two whose formula says the shape without doubt). Anything else needs to be saved / imported again.
 */
export function nestShapeFromFormula(areaFormula: string | null, width: number, length: number): NestShape | null {
  const f = (areaFormula ?? "").replace(/\s+/g, "");
  const c = CIRCLE_RE.exec(f);
  if (c) {
    const d = Number(c[1]) * 1000;
    return d > 0 && Math.abs(width * 1000 - d) <= d * 0.01 + 0.01 && Math.abs(length * 1000 - d) <= d * 0.01 + 0.01 ? { kind: "circle", d } : null;
  }
  const a = ARC_RE.exec(f);
  if (a && Math.abs(Number(a[2]) - Number(a[4])) < 1e-9) return cleanNestShape({ kind: "arc", r: Number(a[2]) * 1000, w: Number(a[3]) * 1000, angle: Number(a[1]) });
  return null;
}
