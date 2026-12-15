import type ExcelJS from "exceljs";
import type { TakeoffDrawingRow, TakeoffPartRow } from "@/features/takeoff/types";
import { assemblyLabels, type Lists } from "@/features/takeoff/parts-export";
import { addKeyValues, addTable, round, stamp, type Cell, type Col } from "./excel-common";
import type { AccessoryRow } from "./raw-material";
import type { Piece1D } from "../nest-boost-1d/engine";
import { isBarPlate } from "../part-routing";
import { areaPerMeterOf, normalizeBarKind, weightPerMeterOf } from "./profile-weight";

/** The project's Part List, as the report needs it: every drawing with its parts + the assembly / scope / work-order lists. */
export interface PartListInput {
  drawings: TakeoffDrawingRow[];
  lists: Lists | null;
}

const n = (v: unknown): number => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
};
const g = (p: TakeoffPartRow) => (p.geometry ?? {}) as Record<string, unknown>;
/** metres -> whole millimetres (null when the size is not filled in) */
const mm = (m: unknown): number | null => (n(m) > 0 ? Math.round(n(m) * 1000) : null);
const dash = (v: string | null | undefined) => (v && v.trim() ? v.trim() : "—");
const per = (total: number, qty: number, d: number) => (qty > 0 ? round(total / qty, d) : 0);
const isFlatBar = (profile: string) => /^\s*(FB|FLAT\s*BAR|FLAT)\b/i.test(profile);

export const PART_LIST_SHEETS = {
  plates: "Part list - Plates (2D)",
  sections: "Part list - Sections & pipes",
  accessories: "Accessories",
} as const;

interface Ctx {
  label: Map<string, string>;
  order: Map<string, number>;
  scope: (p: TakeoffPartRow) => string;
  wo: (p: TakeoffPartRow) => string;
  drawing: Map<string, string>;
}

function context(input: PartListInput): Ctx {
  const { label, order } = assemblyLabels(input.lists);
  const drawing = new Map<string, string>();
  for (const d of input.drawings) for (const p of d.parts) drawing.set(p.id, d.drawingNumber);
  return {
    label, order, drawing,
    scope: (p) => (p.scopeId ? dash(input.lists?.scopes.find((s) => s.id === p.scopeId)?.description) : "—"),
    wo: (p) => {
      const w = p.workOrderGroupId ? input.lists?.workOrders.find((x) => x.id === p.workOrderGroupId) : null;
      return w ? `${w.code}${w.name ? ` — ${w.name}` : ""}` : "—";
    },
  };
}

/** Parts of the given types, in assembly order, then POS, then item number. */
function select(input: PartListInput, ctx: Ctx, types: TakeoffPartRow["partType"][], bars: "only" | "none" | "any" = "any"): TakeoffPartRow[] {
  const all = input.drawings.flatMap((d) => d.parts).filter((p) => types.includes(p.partType) && (bars === "any" || (bars === "only") === isBarPlate(p)));
  const pos = (p: TakeoffPartRow) => p.posNo ?? "";
  return all.sort(
    (a, b) =>
      (ctx.order.get(a.groupId ?? "") ?? 1e9) - (ctx.order.get(b.groupId ?? "") ?? 1e9) ||
      pos(a).localeCompare(pos(b), undefined, { numeric: true }) ||
      a.itemNo - b.itemNo,
  );
}

function sheet(wb: ExcelJS.Workbook, name: string, title: string, projectName: string | undefined, count: number, cols: Col[], rows: Cell[][], note?: string): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(name);
  ws.getCell(1, 1).value = title;
  ws.getCell(1, 1).font = { bold: true, size: 16 };
  const head = addKeyValues(ws, 2, [["Project", projectName || "—"], ["Date", stamp()]]) + 1;
  if (!count) {
    ws.getCell(head, 1).value = "No parts of this kind in the Part List.";
    return ws;
  }
  const end = addTable(ws, head, cols, rows, { label: "TOTAL" });
  ws.autoFilter = { from: { row: head, column: 1 }, to: { row: head + rows.length, column: cols.length } };
  ws.views = [{ state: "frozen", ySplit: head, showGridLines: false }];
  if (note) {
    ws.getCell(end + 1, 1).value = note;
    ws.getCell(end + 1, 1).font = { italic: true, color: { argb: "FF64748B" } };
  }
  return ws;
}

const TOTAL_NOTE = "Quantities are totals for the whole project (assembly quantity × qty per assembly). Weights use the Part List's own figures.";

/** Plates and cones — everything that is cut from sheet (the 2D nest). */
export function addPlatesPartList(wb: ExcelJS.Workbook, input: PartListInput, projectName?: string): ExcelJS.Worksheet {
  const ctx = context(input);
  const parts = select(input, ctx, ["PLATE", "CONE"], "none");
  const rows: Cell[][] = parts.map((p) => {
    const geo = g(p);
    const cone = p.partType === "CONE";
    const size = cone
      ? [mm(geo.d1) && `Ø${mm(geo.d1)}`, mm(geo.d2) && `Ø${mm(geo.d2)}`].filter(Boolean).join(" / ") + (mm(geo.height) ? ` × H ${mm(geo.height)}` : "")
      : mm(geo.length) && mm(geo.width) ? `${mm(geo.length)} × ${mm(geo.width)}` : "—";
    return [
      p.groupId ? ctx.label.get(p.groupId) ?? "—" : "—", dash(p.posNo), dash(p.description),
      cone ? "Cone" : geo.cutoffFormula ? "Plate (cut-out)" : "Plate",
      dash(p.material), p.thicknessMm != null && n(p.thicknessMm) > 0 ? n(p.thicknessMm) : null, size || "—",
      n(p.qtyPerAssembly) > 0 ? n(p.qtyPerAssembly) : null, n(p.qty),
      per(n(p.totalArea), n(p.qty), 4), round(n(p.totalArea), 4), per(n(p.weightKg), n(p.qty), 3), round(n(p.weightKg), 3),
      round(n(p.paintAreaSqm), 4), ctx.scope(p), ctx.wo(p), dash(p.remark),
    ];
  });
  return sheet(
    wb, PART_LIST_SHEETS.plates, "Part list — Plates (2D)", projectName, rows.length,
    [
      { header: "Assembly", width: 30 }, { header: "POS" }, { header: "Part No. / Description", width: 36 }, { header: "Shape", width: 15 },
      { header: "Material", width: 14 }, { header: "Thk (mm)", fmt: "0.##" }, { header: "Size (mm)", width: 22 },
      { header: "Qty / asm" }, { header: "Total qty", sum: true },
      { header: "Area each (m²)", fmt: "#,##0.0000" }, { header: "Area total (m²)", fmt: "#,##0.000", sum: true },
      { header: "Weight each (kg)", fmt: "#,##0.00" }, { header: "Weight total (kg)", fmt: "#,##0.00", sum: true },
      { header: "Paint area (m²)", fmt: "#,##0.000", sum: true },
      { header: "Scope", width: 18 }, { header: "Work order", width: 20 }, { header: "Remark", width: 22 },
    ],
    rows, TOTAL_NOTE,
  );
}

/** Hot-rolled sections, flat bars and pipes — everything that is cut from bars (the 1D nest). */
export function addSectionsPartList(wb: ExcelJS.Workbook, input: PartListInput, projectName?: string, nestPieces: Piece1D[] = [], maps?: { weightPerMeter: Record<string, number>; areaPerMeter: Record<string, number> }): ExcelJS.Worksheet {
  const ctx = context(input);
  const parts = [...select(input, ctx, ["HOT_ROLLED", "PIPE"]), ...select(input, ctx, ["PLATE"], "only")];
  // pieces typed straight into the 1D nest (not sent from the Part List) would otherwise be missing from the report
  const inList = new Set(parts.map((p) => p.id));
  const extra = nestPieces.filter((x) => !(x.partId && inList.has(x.partId)) && x.length > 0 && x.qty > 0);
  const rows: Cell[][] = parts.map((p) => {
    const geo = g(p);
    const pipe = p.partType === "PIPE";
    const bar = p.partType === "PLATE"; // a plate cut as a flat bar: width x thickness is its profile
    const profile = bar ? `FB ${mm(geo.width) ?? "—"}${n(p.thicknessMm) > 0 ? `x${n(p.thicknessMm)}` : ""}` : pipe ? (mm(geo.od) ? `Ø${mm(geo.od)}${n(p.thicknessMm) > 0 ? ` × ${n(p.thicknessMm)}` : ""}` : "—") : dash(String(geo.profile ?? ""));
    const lengthM = n(geo.length);
    const qty = n(p.qty);
    const totalLen = lengthM * qty;
    // surface area: the paint area per metre for a rolled section, the outer surface for a pipe
    const area = pipe ? n(p.totalArea) : n(p.paintAreaSqm);
    return [
      p.groupId ? ctx.label.get(p.groupId) ?? "—" : "—", dash(p.posNo), dash(p.description),
      pipe ? "Pipe" : bar || isFlatBar(profile) ? "Flat bar" : "Hot rolled", dash(p.material), profile, mm(geo.length),
      n(p.qtyPerAssembly) > 0 ? n(p.qtyPerAssembly) : null, qty,
      totalLen > 0 ? round(n(p.weightKg) / totalLen, 3) : null, round(totalLen, 3),
      per(area, qty, 4), round(area, 4), per(n(p.weightKg), qty, 3), round(n(p.weightKg), 3),
      ctx.scope(p), ctx.wo(p), dash(p.remark),
    ];
  });
  // the nest-only pieces: weight and area from the profile name (flat bars from their size, others from the section library / Part List)
  for (const x of extra) {
    const kind = normalizeBarKind(x.partType);
    const wpm = weightPerMeterOf(kind, x.profile, maps?.weightPerMeter);
    const apm = areaPerMeterOf(kind, x.profile, maps?.areaPerMeter);
    const lenM = x.length / 1000;
    const totalLen = lenM * x.qty;
    const wEach = wpm == null ? null : round(wpm * lenM, 3);
    const aEach = apm == null ? null : round(apm * lenM, 4);
    rows.push([
      "— (1D nest only)", "—", dash(x.name), { FLAT_BAR: "Flat bar", BAR: "Bar", PIPE: "Pipe", HOT_ROLLED: "Hot rolled" }[kind],
      dash(x.material), dash(x.profile), Math.round(x.length), null, x.qty,
      wpm == null ? null : round(wpm, 3), round(totalLen, 3),
      aEach, aEach == null ? null : round(aEach * x.qty, 3), wEach, wEach == null ? null : round(wEach * x.qty, 2),
      "—", "—", "Typed in the 1D nest, not in the Part List",
    ]);
  }
  return sheet(
    wb, PART_LIST_SHEETS.sections, "Part list — Hot rolled, flat bars & pipes (1D)", projectName, rows.length,
    [
      { header: "Assembly", width: 30 }, { header: "POS" }, { header: "Part No. / Description", width: 36 }, { header: "Type", width: 12 },
      { header: "Material", width: 14 }, { header: "Profile / size", width: 16 }, { header: "Length (mm)", fmt: "#,##0" },
      { header: "Qty / asm" }, { header: "Total qty", sum: true },
      { header: "kg / m", fmt: "#,##0.000" }, { header: "Total length (m)", fmt: "#,##0.00", sum: true },
      { header: "Area each (m²)", fmt: "#,##0.0000" }, { header: "Area total (m²)", fmt: "#,##0.000", sum: true },
      { header: "Weight each (kg)", fmt: "#,##0.00" }, { header: "Weight total (kg)", fmt: "#,##0.00", sum: true },
      { header: "Scope", width: 18 }, { header: "Work order", width: 20 }, { header: "Remark", width: 22 },
    ],
    rows, `${TOTAL_NOTE} Area is the surface (paint) area: per-metre paint area × length for sections, the outer surface for pipes; blank-looking 0 means it was not entered.`,
  );
}

/** Bought-out items: bolts, nuts, washers… never nested. */
export function addAccessoriesPartList(wb: ExcelJS.Workbook, input: PartListInput, projectName?: string): ExcelJS.Worksheet {
  const ctx = context(input);
  const parts = select(input, ctx, ["ACCESSORY"]);
  const rows: Cell[][] = parts.map((p) => {
    const geo = g(p);
    return [
      p.groupId ? ctx.label.get(p.groupId) ?? "—" : "—", dash(p.posNo), dash(p.description), dash(p.material),
      n(p.qtyPerAssembly) > 0 ? n(p.qtyPerAssembly) : null, n(p.qty), dash(typeof geo.unit === "string" ? geo.unit : "pcs"),
      n(geo.unitWeightKg) > 0 ? round(n(geo.unitWeightKg), 3) : null, n(p.weightKg) > 0 ? round(n(p.weightKg), 3) : null,
      ctx.scope(p), ctx.wo(p), dash(p.remark),
    ];
  });
  return sheet(
    wb, PART_LIST_SHEETS.accessories, "Accessories", projectName, rows.length,
    [
      { header: "Assembly", width: 30 }, { header: "POS" }, { header: "Description", width: 38 }, { header: "Standard / Material", width: 20 },
      { header: "Qty / asm" }, { header: "Total qty", sum: true }, { header: "Unit" },
      { header: "Unit weight (kg)", fmt: "#,##0.000" }, { header: "Total weight (kg)", fmt: "#,##0.00", sum: true },
      { header: "Scope", width: 18 }, { header: "Work order", width: 20 }, { header: "Remark", width: 22 },
    ],
    rows, "Accessories are bought, not nested: they are not part of the raw material or scrap figures.",
  );
}

/**
 * kg/m and surface m²/m of the sections in the Part List, by profile name — so the nest reports can weigh and measure
 * the bars even for profiles that are not in the built-in table.
 */
export function profileMaps(input: PartListInput | null | undefined): { weightPerMeter: Record<string, number>; areaPerMeter: Record<string, number> } {
  const weightPerMeter: Record<string, number> = {};
  const areaPerMeter: Record<string, number> = {};
  for (const d of input?.drawings ?? []) {
    for (const p of d.parts) {
      if (p.partType !== "HOT_ROLLED") continue;
      const geo = g(p);
      const profile = typeof geo.profile === "string" ? geo.profile.trim() : "";
      if (!profile) continue;
      if (n(geo.weightPerMeter) > 0 && !(profile in weightPerMeter)) weightPerMeter[profile] = n(geo.weightPerMeter);
      if (n(geo.paintAreaPerMeter) > 0 && !(profile in areaPerMeter)) areaPerMeter[profile] = n(geo.paintAreaPerMeter);
    }
  }
  return { weightPerMeter, areaPerMeter };
}

/** The Part List's accessories added up by item (same description, material and unit), for the Overview. */
export function accessoryRows(input: PartListInput | null | undefined): AccessoryRow[] {
  const by = new Map<string, AccessoryRow>();
  for (const d of input?.drawings ?? []) {
    for (const p of d.parts) {
      if (p.partType !== "ACCESSORY") continue;
      const geo = g(p);
      const unit = typeof geo.unit === "string" && geo.unit.trim() ? geo.unit.trim() : "pcs";
      const item = p.description.trim() || "—";
      const k = `${item.toLowerCase()}|${(p.material ?? "").trim().toLowerCase()}|${unit.toLowerCase()}`;
      const e = by.get(k) ?? { item, material: (p.material ?? "").trim(), unit, qty: 0, kg: 0 };
      e.qty += n(p.qty);
      e.kg += n(p.weightKg);
      by.set(k, e);
    }
  }
  return [...by.values()].sort((a, b) => a.item.localeCompare(b.item, undefined, { numeric: true }));
}
