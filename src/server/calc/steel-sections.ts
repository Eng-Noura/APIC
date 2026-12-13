// Section library: weight per metre of the common hot-rolled sections, so picking a profile fills the weight by itself.
// Standard entries are typical table values (EN 10365 / EN 10056 / DIN 1026): check them against your mill's catalogue.
// Surface areas and the sections the catalogue list below does not have (HEM, unequal angles, T, SHS, RHS, CHS…) come from steel-sections-data.ts.
// People add their own sections (or correct a standard one) in the database table `steel_sections`; those win over this list.

import { SECTION_TABLE } from "./steel-sections-data";

export interface SectionDef {
  name: string; // as shown, e.g. "UPN 100"
  weightPerMeter: number; // kg/m
  paintAreaPerMeter?: number | null; // m²/m, when known
  family: string; // "UPN", "IPE", ... or "Custom"
  custom?: boolean;
  id?: string; // database id of a custom section
}

const fam = (family: string, rows: [string, number][], pre = family + " "): SectionDef[] =>
  rows.map(([s, w]) => ({ name: pre + s, weightPerMeter: w, family }));

const CATALOGUE: SectionDef[] = [
  ...fam("IPE", [["80", 6.0], ["100", 8.1], ["120", 10.4], ["140", 12.9], ["160", 15.8], ["180", 18.8], ["200", 22.4], ["220", 26.2], ["240", 30.7], ["270", 36.1], ["300", 42.2], ["330", 49.1], ["360", 57.1], ["400", 66.3], ["450", 77.6], ["500", 90.7], ["550", 106], ["600", 122]]),
  ...fam("IPN", [["80", 5.94], ["100", 8.34], ["120", 11.1], ["140", 14.3], ["160", 17.9], ["180", 21.9], ["200", 26.2], ["220", 31.1], ["240", 36.2], ["260", 41.9], ["280", 47.9], ["300", 54.2], ["320", 61.0], ["340", 68.0], ["360", 76.1], ["380", 84.0], ["400", 92.4], ["450", 115], ["500", 141], ["550", 167], ["600", 199]]),
  ...fam("HEA", [["100", 16.7], ["120", 19.9], ["140", 24.7], ["160", 30.4], ["180", 35.5], ["200", 42.3], ["220", 50.5], ["240", 60.3], ["260", 68.2], ["280", 76.4], ["300", 88.3], ["320", 97.6], ["340", 105], ["360", 112], ["400", 125], ["450", 140], ["500", 155], ["550", 166], ["600", 178]]),
  ...fam("HEB", [["100", 20.4], ["120", 26.7], ["140", 33.7], ["160", 42.6], ["180", 51.2], ["200", 61.3], ["220", 71.5], ["240", 83.2], ["260", 93.0], ["280", 103], ["300", 117], ["320", 127], ["340", 134], ["360", 142], ["400", 155], ["450", 171], ["500", 187], ["550", 199], ["600", 212]]),
  ...fam("UPN", [["50 x 25", 3.86], ["50", 5.59], ["65", 7.09], ["80", 8.64], ["100", 10.6], ["120", 13.4], ["140", 16.0], ["160", 18.8], ["180", 22.0], ["200", 25.3], ["220", 29.4], ["240", 33.2], ["260", 37.9], ["280", 41.8], ["300", 46.2], ["320", 59.5], ["350", 60.6], ["380", 63.1], ["400", 71.8]]),
  // equal angles "L a x a x t"
  ...([
    [20, 3, 0.88], [25, 3, 1.12], [25, 4, 1.45], [30, 3, 1.36], [30, 4, 1.78], [35, 4, 2.09], [40, 4, 2.42], [40, 5, 2.97], [45, 4, 2.74], [45, 5, 3.38],
    [50, 4, 3.06], [50, 5, 3.77], [50, 6, 4.47], [60, 5, 4.57], [60, 6, 5.42], [60, 8, 7.09], [65, 6, 5.91], [70, 6, 6.38], [70, 7, 7.38], [75, 6, 6.85],
    [75, 8, 8.99], [80, 6, 7.34], [80, 8, 9.63], [80, 10, 11.9], [90, 7, 9.61], [90, 8, 10.9], [90, 9, 12.2], [90, 10, 13.4], [100, 8, 12.2], [100, 10, 15.0],
    [100, 12, 17.8], [110, 10, 16.6], [120, 10, 18.2], [120, 12, 21.6], [130, 12, 23.6], [150, 10, 23.0], [150, 12, 27.3], [150, 15, 33.8], [160, 15, 36.2],
    [200, 16, 48.5], [200, 20, 59.9],
  ] as [number, number, number][]).map(([a, t, w]): SectionDef => ({ name: `L ${a}x${a}x${t}`, weightPerMeter: w, family: "Equal angles" })),
];

/** "UPN 100", "upn100", "L 70×70×7", "L70X70X7" all give the same key; "HE160B" and "HEB 160" too. */
export function sectionKey(name: string): string {
  return name.toUpperCase().replace(/[×*]/g, "X").replace(/[\s_\-]+/g, "").replace(/^HE(\d+)(AA|A|B|M)$/, "HE$2$1");
}

/**
 * Every standard section with its weight and surface area per metre. Where the catalogue above has the section its (table) weight is kept
 * and only the area is added; the rest of the table (about 400 more sections) is appended as it is.
 */
export const STANDARD_SECTIONS: SectionDef[] = (() => {
  const table = new Map(SECTION_TABLE.map(([name, family, w, a]) => [sectionKey(name), { name, family, weightPerMeter: w, paintAreaPerMeter: a } as SectionDef]));
  const seen = new Set<string>();
  // the few catalogue sections that are not in the table: an equal angle's surface is 4 × a, a channel's (2h + 4b − 2tw) from its DIN 1026 size
  const CHANNEL: Record<string, number> = { UPN50X25: (2 * 50 + 4 * 25 - 2 * 5) / 1000, UPN50: (2 * 50 + 4 * 38 - 2 * 5) / 1000, UPN65: (2 * 65 + 4 * 42 - 2 * 5.5) / 1000 };
  const own = (s: SectionDef): number | null => {
    const k = sectionKey(s.name);
    const angle = /^L(\d+(?:\.\d+)?)X\1X/.exec(k);
    return CHANNEL[k] ?? (angle ? (4 * Number(angle[1])) / 1000 : null);
  };
  const merged = CATALOGUE.map((s) => {
    const k = sectionKey(s.name);
    const t = table.get(k);
    if (t) seen.add(k);
    return { ...s, paintAreaPerMeter: s.paintAreaPerMeter ?? t?.paintAreaPerMeter ?? own(s) };
  });
  return [...merged, ...[...table].filter(([k]) => !seen.has(k)).map(([, d]) => d)];
})();

/** The standard list with the person's own sections on top (a custom section with the same key replaces the standard one). */
export function buildSectionLibrary(custom: SectionDef[]): SectionDef[] {
  const mine = new Map(custom.map((c) => [sectionKey(c.name), { ...c, custom: true, family: "Custom" }]));
  return [...[...mine.values()].sort((a, b) => a.name.localeCompare(b.name)), ...STANDARD_SECTIONS.filter((s) => !mine.has(sectionKey(s.name)))];
}

export function findSection(library: SectionDef[], name: string): SectionDef | null {
  const k = sectionKey(name);
  return k ? library.find((s) => sectionKey(s.name) === k) ?? null : null;
}
