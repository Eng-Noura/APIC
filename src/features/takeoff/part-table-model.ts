// The Part List's three tables — rules only, no React, no database.
//
//   2D Nesting   plates, sheets and cones (a cone is a sheet part, rolled from its flat pattern)
//   1D Nesting   profiles, bars, pipes             (nestKindOf = "1D")
//   Accessories  bolts, nuts, washers…        (nestKindOf = "NONE": bought out, never nested)
//
// A part is in exactly one table: the one the existing routing (`nestKindOf`) says. Nothing is recalculated here.

import { isNestable, nestKindOf, partTo1DPiece } from "@/features/nesting/part-routing";
import type { PartType, TakeoffDrawingRow, TakeoffPartRow } from "./types";

export type TabId = "2D" | "1D" | "ACC";

export const TABS: { id: TabId; title: string; subtitle: string; noun: string }[] = [
  { id: "2D", title: "2D Nesting", subtitle: "Plates & Sheets", noun: "plates and sheets" },
  { id: "1D", title: "1D Nesting", subtitle: "Profiles & Bars", noun: "profiles and bars" },
  { id: "ACC", title: "Accessories", subtitle: "Bolts, Nuts & Washers", noun: "accessories" },
];

export const TAB_IDS: TabId[] = ["2D", "1D", "ACC"];

export function tabOf(part: Pick<TakeoffPartRow, "partType" | "geometry">): TabId {
  // a cone is made from sheet (its area and thickness give the weight, it has no bar length), so it is listed with the plates
  if (part.partType === "CONE") return "2D";
  const k = nestKindOf(part.partType, part.geometry);
  return k === "2D" ? "2D" : k === "1D" ? "1D" : "ACC";
}

/** A part together with the drawing it sits in (the drawing is where Add / Import / Edit write to). */
export interface PartListRow {
  part: TakeoffPartRow;
  drawingId: string;
  drawingNumber: string;
  drawingTitle: string;
}

export function splitByTab(drawings: TakeoffDrawingRow[]): Record<TabId, PartListRow[]> {
  const out: Record<TabId, PartListRow[]> = { "2D": [], "1D": [], ACC: [] };
  for (const d of drawings) {
    for (const part of d.parts) out[tabOf(part)].push({ part, drawingId: d.id, drawingNumber: d.drawingNumber, drawingTitle: d.title });
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ small readers

const n = (v: unknown): number => {
  const x = typeof v === "number" ? v : Number(v);
  return Number.isFinite(x) ? x : 0;
};
const geo = (p: TakeoffPartRow) => (p.geometry ?? {}) as Record<string, unknown>;

export const PART_TYPE_LABEL: Record<PartType, string> = {
  PLATE: "Plate",
  HOT_ROLLED: "Hot Rolled",
  CONE: "Cone",
  PIPE: "Pipe",
  ACCESSORY: "Accessory",
};

/** One line describing the geometry (the same text the Part List has always shown). */
export function geometrySummary(part: TakeoffPartRow): string {
  const g = geo(part);
  const v = (x: unknown) => n(x) || "—";
  switch (part.partType) {
    case "PLATE":
      return `${v(g.width)} × ${v(g.length)} m${g.cutoffFormula ? ", cut-out" : ""}`;
    case "CONE":
      return `D1 ${v(g.d1)} / D2 ${v(g.d2)} / H ${v(g.height)} m`;
    case "PIPE":
      return `OD ${v(g.od)} m × L ${v(g.length)} m`;
    case "HOT_ROLLED":
      return `${String(g.profile ?? "—")}, L ${v(g.length)} m`;
    case "ACCESSORY":
      return `per ${String(g.unit ?? "pcs")}${n(g.unitWeightKg) > 0 ? `, ${n(g.unitWeightKg)} kg each` : ", no weight"}`;
    default:
      return "—";
  }
}

/** Cut length in metres (hot rolled / pipe); null for parts that have none. */
export function lengthM(part: TakeoffPartRow): number | null {
  if (part.partType !== "HOT_ROLLED" && part.partType !== "PIPE") return null;
  const l = n(geo(part).length);
  return l > 0 ? l : null;
}

/** Profile of a hot-rolled part, "PIPE ⌀…" for a pipe, otherwise the geometry line. */
export function profileText(part: TakeoffPartRow): string {
  const g = geo(part);
  if (part.partType === "HOT_ROLLED") return String(g.profile ?? "").trim() || "—";
  return geometrySummary(part);
}

export const accessoryUnit = (part: TakeoffPartRow): string => String(geo(part).unit ?? "").trim() || "pcs";
export const accessoryUnitWeightKg = (part: TakeoffPartRow): number | null => {
  const w = n(geo(part).unitWeightKg);
  return w > 0 ? w : null;
};

const ACCESSORY_KINDS: [RegExp, string][] = [
  [/\bwashers?\b/i, "Washer"],
  [/\bnuts?\b/i, "Nut"],
  [/\bbolts?\b/i, "Bolt"],
  [/\bscrews?\b/i, "Screw"],
  [/\b(studs?|threaded rods?)\b/i, "Stud"],
  [/\banchors?\b/i, "Anchor"],
];

/** Display label only (the stored type stays ACCESSORY): "Bolt", "Nut", "Washer"… read from the description. */
export function accessoryKind(part: TakeoffPartRow): string {
  for (const [re, label] of ACCESSORY_KINDS) if (re.test(part.description)) return label;
  return "Accessory";
}

// ------------------------------------------------------------------------------------------------ status

export type StatusTone = "success" | "info" | "warn" | "danger" | "muted";
export interface PartStatus { label: string; tone: StatusTone; hint: string }

const linked = (p: TakeoffPartRow, kind: "2D" | "1D") => p.nestKind === kind && p.nestPartId !== null;

/** Where the part stands, from data the Part List already holds (nest link, DXF, bar length, unit weight). */
export function partStatus(part: TakeoffPartRow): PartStatus {
  switch (tabOf(part)) {
    case "2D":
      if (part.dxf && !part.dxf.valid) return { label: "DXF error", tone: "danger", hint: part.dxf.errorMessage ?? "The DXF file is not valid" };
      if (linked(part, "2D")) return { label: "In nest", tone: "success", hint: "This part is in the project's 2D nest" };
      if (part.dxf?.valid) return { label: "Ready to nest", tone: "info", hint: "It has a valid DXF and can be sent to 2D Nesting" };
      return { label: "No DXF", tone: "muted", hint: "Upload a DXF to nest this plate" };
    case "1D": {
      if (linked(part, "1D")) return { label: "In nest", tone: "success", hint: "This part is in the project's 1D nest" };
      if (part.partType === "CONE") return { label: "Not nestable", tone: "muted", hint: "A cone has no bar length" };
      if (isNestable(part)) return { label: "Ready to nest", tone: "info", hint: "It can be sent to 1D Nesting" };
      const why = partTo1DPiece(part);
      return { label: "Incomplete", tone: "warn", hint: "error" in why ? `Cannot be nested: ${why.error}` : "Cannot be nested" };
    }
    default:
      return accessoryUnitWeightKg(part)
        ? { label: "Weight set", tone: "success", hint: "Weight is calculated from the unit weight" }
        : { label: "No weight", tone: "warn", hint: "No unit weight: its weight counts as 0 kg" };
  }
}

// ------------------------------------------------------------------------------------------------ columns

export interface ColumnDef {
  id: string;
  label: string;
  align?: "left" | "right" | "center";
  sortable?: boolean;
  defaultVisible: boolean;
  /** cannot be hidden in Column settings */
  locked?: boolean;
  /** shown in the Column settings list with this hint (for the columns that are off by default) */
  hint?: string;
}

const col = (id: string, label: string, o: Partial<ColumnDef> = {}): ColumnDef => ({ id, label, defaultVisible: true, sortable: true, ...o });

const ITEM = col("item", "Item", { locked: true });
const DESC = col("description", "Description", { locked: true });
const ACTIONS = col("actions", "Actions", { locked: true, sortable: false, align: "right" });
const GROUPS = [col("assembly", "Assembly"), col("scope", "Scope"), col("workOrder", "Work Order")];
const EXTRA = [
  col("drawing", "Drawing", { defaultVisible: false }),
  col("posNo", "Pos No", { defaultVisible: false }),
  col("remark", "Remark", { defaultVisible: false }),
];

export const COLUMNS: Record<TabId, ColumnDef[]> = {
  "2D": [
    ITEM, DESC,
    col("type", "Type"),
    col("geometry", "Geometry", { sortable: false }),
    col("material", "Material Grade"),
    col("side", "Side"),
    col("qty", "Qty", { align: "right" }),
    col("thickness", "Thk (mm)", { align: "right" }),
    col("paint", "Paint", { align: "center" }),
    col("totalArea", "Total Area", { align: "right" }),
    col("paintArea", "Paint Area", { align: "right" }),
    col("weight", "Weight (kg)", { align: "right" }),
    ...GROUPS,
    col("status", "Status"),
    col("dxf", "DXF", { sortable: false, align: "center" }),
    ...EXTRA,
    ACTIONS,
  ],
  "1D": [
    ITEM, DESC,
    col("type", "Type"),
    col("geometry", "Profile / Geometry", { sortable: false }),
    col("material", "Material Grade"),
    col("side", "Side"),
    col("qty", "Qty", { align: "right" }),
    col("length", "Length (m)", { align: "right" }),
    col("weight", "Weight (kg)", { align: "right" }),
    ...GROUPS,
    col("status", "Status"),
    col("thickness", "Thk (mm)", { align: "right", defaultVisible: false }),
    col("paint", "Paint", { align: "center", defaultVisible: false }),
    col("totalArea", "Total Area", { align: "right", defaultVisible: false }),
    col("paintArea", "Paint Area", { align: "right", defaultVisible: false }),
    ...EXTRA,
    ACTIONS,
  ],
  ACC: [
    ITEM, DESC,
    col("material", "Standard / Specification"),
    col("type", "Type"),
    col("assembly", "Assembly"),
    col("qty", "Qty", { align: "right" }),
    col("unit", "Unit"),
    col("unitWeight", "Unit Weight (kg)", { align: "right" }),
    col("weight", "Total Weight (kg)", { align: "right" }),
    col("scope", "Scope"),
    col("workOrder", "Work Order"),
    col("status", "Status"),
    col("side", "Side", { defaultVisible: false }),
    ...EXTRA,
    ACTIONS,
  ],
};

export function defaultVisibleColumns(tab: TabId): string[] {
  return COLUMNS[tab].filter((c) => c.defaultVisible).map((c) => c.id);
}

/** The columns to draw: the saved choice (only ids that still exist) plus the locked ones, in the table's own order. */
export function visibleColumns(tab: TabId, saved: string[] | undefined): ColumnDef[] {
  const want = new Set(saved ?? defaultVisibleColumns(tab));
  return COLUMNS[tab].filter((c) => c.locked || want.has(c.id));
}

// ------------------------------------------------------------------------------------------------ sorting

export interface Lookups {
  asm: Map<string, { code: string; name: string }>;
  scope: Map<string, { description: string }>;
  wo: Map<string, { code: string; name: string }>;
}

export const emptyLookups = (): Lookups => ({ asm: new Map(), scope: new Map(), wo: new Map() });

export type SortState = { col: string; dir: "asc" | "desc" } | null;

type Key = string | number | null;

export function sortKey(colId: string, row: PartListRow, look: Lookups): Key {
  const p = row.part;
  switch (colId) {
    case "item": return p.itemNo;
    case "description": return p.description;
    case "type": return COLUMN_TYPE_KEY(p);
    case "material": return p.material;
    case "side": return p.side;
    case "qty": return p.qty;
    case "thickness": return p.thicknessMm;
    case "paint": return p.paintSides;
    case "totalArea": return n(p.totalArea);
    case "paintArea": return n(p.paintAreaSqm);
    case "weight": return n(p.weightKg);
    case "length": return lengthM(p);
    case "unit": return accessoryUnit(p);
    case "unitWeight": return accessoryUnitWeightKg(p);
    case "assembly": return p.groupId ? look.asm.get(p.groupId)?.code ?? "?" : null;
    case "scope": return p.scopeId ? look.scope.get(p.scopeId)?.description ?? "?" : null;
    case "workOrder": return p.workOrderGroupId ? look.wo.get(p.workOrderGroupId)?.code ?? "?" : null;
    case "status": return partStatus(p).label;
    case "drawing": return row.drawingNumber;
    case "posNo": return p.posNo;
    case "remark": return p.remark;
    default: return null;
  }
}

const COLUMN_TYPE_KEY = (p: TakeoffPartRow): string => (p.partType === "ACCESSORY" ? accessoryKind(p) : PART_TYPE_LABEL[p.partType]);

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Stable sort; empty values always last. `null` sort = the order the data came in (drawing, then item). */
export function sortRows(rows: PartListRow[], sort: SortState, look: Lookups): PartListRow[] {
  if (!sort) return rows;
  const dir = sort.dir === "asc" ? 1 : -1;
  const keyed = rows.map((row, i) => ({ row, i, k: sortKey(sort.col, row, look) }));
  keyed.sort((a, b) => {
    const aEmpty = a.k === null || a.k === "";
    const bEmpty = b.k === null || b.k === "";
    if (aEmpty || bEmpty) return aEmpty === bEmpty ? a.i - b.i : aEmpty ? 1 : -1;
    const c = typeof a.k === "number" && typeof b.k === "number" ? a.k - b.k : collator.compare(String(a.k), String(b.k));
    return c !== 0 ? c * dir : a.i - b.i;
  });
  return keyed.map((x) => x.row);
}

/** Header click: ascending → descending → back to the natural order. */
export function nextSort(current: SortState, colId: string): SortState {
  if (!current || current.col !== colId) return { col: colId, dir: "asc" };
  return current.dir === "asc" ? { col: colId, dir: "desc" } : null;
}

// ------------------------------------------------------------------------------------------------ progressive loading

/** Every row is drawn up to this many; beyond it "Show more" adds another step (never numbered pages). */
export const ROWS_STEP = 300;

export function progressLabel(shown: number, total: number): string {
  const s = total === 1 ? "" : "s";
  return shown >= total ? `Showing all ${total} part${s}` : `Showing ${shown} of ${total} parts`;
}

// ------------------------------------------------------------------------------------------------ totals

export function totalsOf(rows: PartListRow[]) {
  let weightKg = 0, areaSqm = 0, paintSqm = 0;
  for (const { part } of rows) {
    weightKg += n(part.weightKg);
    areaSqm += n(part.totalArea);
    paintSqm += n(part.paintAreaSqm);
  }
  return { count: rows.length, weightKg, areaSqm, paintSqm };
}
