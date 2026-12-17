import { type NestCfg } from "./saved-nests";
import {
type Group,type OptResult,type LotOverride
} from "./engine";

/** Own settings typed per thickness → what the optimiser takes (empty / invalid fields follow the nest's settings). */
export function lotSettingsOf(c: NestCfg): LotOverride[] | undefined {
  const out: LotOverride[] = [];
  for (const [key, v] of Object.entries(c.lots ?? {})) {
    const i = key.indexOf("\u0000");
    const num = (t: string | undefined, min: number) => (t !== undefined && t.trim() !== "" && Number.isFinite(Number(t)) && Number(t) >= min ? Number(t) : undefined);
    const o: LotOverride = { th: Number(key.slice(0, i)) || 0, material: key.slice(i + 1), mg: num(v.mg, 0), gp: num(v.gp, 0), ro: num(v.ro, 0), tm: num(v.tm, 1) };
    if (o.mg !== undefined || o.gp !== undefined || o.ro !== undefined || o.tm !== undefined) out.push(o);
  }
  return out.length ? out : undefined;
}

export const sameTxt = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A sheet always carries the material / thickness of the parts that are on it (the current values from the parts list,
 * so editing a part's material afterwards is followed too). Sheets without parts, or whose parts disagree, are left as they are.
 * Returns true when something changed.
 */
export function syncSheetLots(r: OptResult | null, groups: Group[]): boolean {
  if (!r) return false;
  const byId = new Map(groups.map((g) => [g.id, g]));
  let changed = false;
  for (const sh of r.sheets) {
    if (!sh.items.length) continue;
    const lots = new Set(sh.items.map((it) => { const g = byId.get(it.g.id) ?? it.g; return `${g.th || 0}\u0000${g.material || ""}`; }));
    if (lots.size !== 1) continue;
    const g0 = byId.get(sh.items[0].g.id) ?? sh.items[0].g;
    if ((sh.th || 0) !== (g0.th || 0) || (sh.material || "") !== (g0.material || "")) {
      sh.th = g0.th || 0;
      sh.material = g0.material || "";
      changed = true;
    }
  }
  return changed;
}

// mm-per-unit for the unit label the server-side DXF parser detected.
export const UNIT_SCALE: Record<string, number> = { in: 25.4, ft: 304.8, mm: 1, cm: 10, m: 1000, "µm": 0.001, dm: 100 };
