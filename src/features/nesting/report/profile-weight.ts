import { STANDARD_SECTIONS, findSection } from "@/server/calc/steel-sections";

/** Steel density as kg per (mm² · m): a w×t mm flat bar weighs w × t × 0.00785 kg/m. */
const KG_PER_MM2_M = 0.00785;

/** Standard section weights (kg/m) for the common rolled profiles (others come from the section library, see below). */
const UPN: Record<number, number> = { 80: 8.64, 100: 10.6, 120: 13.4, 140: 16, 160: 18.8, 180: 22, 200: 25.3, 220: 29.4, 240: 33.2, 260: 37.9, 280: 41.8, 300: 46.2 };
const IPE: Record<number, number> = { 80: 6, 100: 8.1, 120: 10.4, 140: 12.9, 160: 15.8, 180: 18.8, 200: 22.4, 220: 26.2, 240: 30.7, 270: 36.1, 300: 42.2 };

/** A flat bar written the long way ("FB60x6"). A bare size ("50*125") is NOT guessed from its name: the piece's type says what it is (see below). */
const FLAT = /^(?:FB|FLATBAR|FLAT)(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)$/;

const norm = (s: string) => s.toUpperCase().replace(/[\s_-]+/g, "").replace(/[×*]/g, "X");

/**
 * kg per metre of a profile name ("FB60x6", "UPN 300", "IPE200"), or null when unknown.
 * `overrides` (profile name -> kg/m) always wins, so any profile can be supplied by the caller.
 */
export function profileWeightPerMeter(profile: string, overrides?: Record<string, number>): number | null {
  const key = norm(profile || "");
  if (!key) return null;
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) if (norm(k) === key && v > 0) return v;
  }
  const fb = FLAT.exec(key);
  if (fb) return Number(fb[1]) * Number(fb[2]) * KG_PER_MM2_M;
  const sec = /^(UPN|IPE)(\d+)$/.exec(key);
  const own = sec ? (sec[1] === "UPN" ? UPN : IPE)[Number(sec[2])] : undefined;
  if (own) return own;
  // anything else (HEA / HEB / HEM, angles, T, SHS, RHS, CHS …): the app's section library, the same one the Part List picks from
  return findSection(STANDARD_SECTIONS, profile)?.weightPerMeter ?? null;
}

/**
 * Surface (paint) area of a profile in m² per metre: a flat bar from its size (2 × (w + t) mm), anything else from
 * `overrides` or the section library (profile name -> m²/m, e.g. the "paint area per metre" typed in the Part List). Null when unknown.
 */
export function profileAreaPerMeter(profile: string, overrides?: Record<string, number>): number | null {
  const key = norm(profile || "");
  if (!key) return null;
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) if (norm(k) === key && v > 0) return v;
  }
  const fb = FLAT.exec(key);
  if (fb) return (2 * (Number(fb[1]) + Number(fb[2]))) / 1000;
  return findSection(STANDARD_SECTIONS, profile)?.paintAreaPerMeter ?? null;
}

// ------------------------------------------------------------------------------------------------ by the piece's TYPE
// The 1D tool and the Part List say what a piece IS (flat bar / bar / hot rolled / pipe); the weight follows the type, nothing is guessed from the name.

export type BarKind = "FLAT_BAR" | "BAR" | "HOT_ROLLED" | "PIPE";

const num = (s: string) => Number(s.replace(",", "."));

/** Width x thickness of a flat bar (or the two sides of a solid rectangular / square bar): "125x50", "FB 125x50", "125*50" (mm). */
export function parseFlatBarSize(profile: string): { w: number; t: number } | null {
  const m = /^\s*(?:FB|FLAT\s*BAR|FLAT|PL)?\s*(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*$/i.exec(profile || "");
  if (!m) return null;
  const w = num(m[1]), t = num(m[2]);
  return w > 0 && t > 0 ? { w, t } : null;
}

/** A solid bar: round ("Ø20", "D20", "R20 = radius 20", "20") or square / rectangular ("25x25" = two sides). Section: "round" (area, perimeter) or the two sides. */
export function parseBarSize(profile: string): { kind: "round"; d: number } | { kind: "rect"; w: number; t: number } | null {
  const rect = parseFlatBarSize(profile);
  if (rect) return { kind: "rect", ...rect };
  const m = /^\s*(?:BAR|ROUND(?:\s*BAR)?|RB)?\s*([ØøDdRr⌀]?)\s*(\d+(?:[.,]\d+)?)\s*$/.exec(profile || "");
  if (!m) return null;
  const v = num(m[2]);
  if (!(v > 0)) return null;
  return { kind: "round", d: m[1].toUpperCase() === "R" ? 2 * v : v };
}

/** "PIPE OD60.3x3.2" -> outer diameter and wall (mm). */
export function parsePipeSize(profile: string): { od: number; t: number } | null {
  const m = /^\s*PIPE\s*(?:OD)?\s*[Øø]?\s*(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*$/i.exec(profile || "");
  if (!m) return null;
  const od = num(m[1]), t = num(m[2]);
  return od > 0 && t > 0 && t * 2 < od ? { od, t } : null;
}

/** kg per metre of a piece of this TYPE and profile, or null when the size cannot be read (hot rolled: the tables / `overrides`). */
export function weightPerMeterOf(kind: BarKind, profile: string, overrides?: Record<string, number>): number | null {
  switch (kind) {
    case "FLAT_BAR": { const s = parseFlatBarSize(profile); return s ? s.w * s.t * KG_PER_MM2_M : null; }
    case "BAR": {
      const s = parseBarSize(profile);
      return !s ? null : s.kind === "round" ? (Math.PI / 4) * s.d * s.d * KG_PER_MM2_M : s.w * s.t * KG_PER_MM2_M;
    }
    case "PIPE": { const s = parsePipeSize(profile); return s ? Math.PI * (s.od - s.t) * s.t * KG_PER_MM2_M : null; }
    default: return profileWeightPerMeter(profile, overrides);
  }
}

/** Surface (paint) area in m² per metre of a piece of this TYPE and profile, or null when unknown. */
export function areaPerMeterOf(kind: BarKind, profile: string, overrides?: Record<string, number>): number | null {
  switch (kind) {
    case "FLAT_BAR": { const s = parseFlatBarSize(profile); return s ? (2 * (s.w + s.t)) / 1000 : null; }
    case "BAR": {
      const s = parseBarSize(profile);
      return !s ? null : s.kind === "round" ? (Math.PI * s.d) / 1000 : (2 * (s.w + s.t)) / 1000;
    }
    case "PIPE": { const s = parsePipeSize(profile); return s ? (Math.PI * s.od) / 1000 : null; }
    default: return profileAreaPerMeter(profile, overrides);
  }
}

/** Old saved nests call a flat bar "PLATE"; anything unknown is hot rolled. */
export function normalizeBarKind(t: unknown): BarKind {
  return t === "FLAT_BAR" || t === "PLATE" ? "FLAT_BAR" : t === "BAR" || t === "PIPE" ? t : "HOT_ROLLED";
}
