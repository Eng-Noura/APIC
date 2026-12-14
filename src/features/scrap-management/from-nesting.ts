import type { MaterialRequestLine } from "@/features/nesting/nest-boost/material-requests";
import type { RawRow } from "@/features/nesting/report/raw-material";

// One stock-sheet size of the 2D nest, as the Scrap Management table needs it (geometry only — no prices).
export interface ScrapSource {
  /** "2D" = a plate size of the 2D nest (default); "1D" = a profile + bar length of the 1D nest. */
  kind?: "2D" | "1D";
  /** 1D only: the profile name (e.g. "HEB 160") and its weight per metre. For a 1D source `widthMm` is the bar length and `lengthMm` is 0. */
  profile?: string;
  kgPerM?: number;
  key: string;
  label: string;
  material: string;
  thicknessMm: number;
  widthMm: number;
  lengthMm: number;
  usedAreaSqm: number;
  usedWeightKg: number;
  buyQty: number;
  buyAreaSqm: number;
  buyWeightKg: number;
}

const STEEL_KG_PER_M2_MM = 7.85;

/**
 * Material-request lines are what the 2D Nesting tab already shows as "what to order":
 * sheets bought, kg of those sheets, kg that is parts. Scrap Management reads the same numbers so both tabs agree.
 * Lines without a thickness can't be weighed, so they are returned separately instead of being priced as 0 kg.
 */
export function sourcesFromMaterialLines(lines: MaterialRequestLine[]): { sources: ScrapSource[]; unweighable: number } {
  const sources: ScrapSource[] = [];
  let unweighable = 0;
  for (const l of lines) {
    if (l.sheetKg == null || l.partsKg == null || l.thicknessMm <= 0) { unweighable++; continue; }
    const material = l.material || "Steel";
    sources.push({
      key: l.code,
      label: `${material} ${l.thicknessMm} mm — ${l.widthMm} x ${l.heightMm}`,
      material,
      thicknessMm: l.thicknessMm,
      widthMm: l.widthMm,
      lengthMm: l.heightMm,
      buyQty: l.sheets,
      buyAreaSqm: (l.widthMm * l.heightMm * l.sheets) / 1e6,
      buyWeightKg: l.sheetKg,
      usedWeightKg: l.partsKg,
      usedAreaSqm: l.partsKg / (l.thicknessMm * STEEL_KG_PER_M2_MM),
    });
  }
  return { sources, unweighable };
}

/**
 * The bars of the 1D nest (what to buy per profile + bar length, from rawRows1D) as Scrap Management sources.
 * A profile whose weight per metre is unknown can't be weighed, so it is counted in `unweighable` instead of being priced as 0 kg.
 * For these rows `widthMm` holds the bar length (mm) and `lengthMm` is 0.
 */
export function sourcesFromRawRows1D(rows: RawRow[]): { sources: ScrapSource[]; unweighable: number } {
  const sources: ScrapSource[] = [];
  let unweighable = 0;
  for (const r of rows) {
    if (r.kind !== "1D") continue;
    const len = r.barLen ?? 0;
    if (r.buyKg == null || r.usedKg == null || !(len > 0) || !(r.qty > 0)) { unweighable++; continue; }
    const profile = r.profile || r.source;
    const material = r.material || "Steel";
    sources.push({
      kind: "1D",
      profile,
      kgPerM: r.buyKg / ((r.qty * len) / 1000),
      key: `1D|${profile}|${r.material ?? ""}|${len}`,
      label: `${profile}  L=${len}${r.material ? ` · ${r.material}` : ""}`,
      material,
      thicknessMm: 0,
      widthMm: len,
      lengthMm: 0,
      buyQty: r.qty,
      buyAreaSqm: r.buyArea ?? 0,
      buyWeightKg: r.buyKg,
      usedWeightKg: r.usedKg,
      usedAreaSqm: r.usedArea ?? 0,
    });
  }
  return { sources, unweighable };
}
