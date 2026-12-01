"use client";
import * as React from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import {
  PART_TYPE_LABEL, accessoryKind, accessoryUnit, accessoryUnitWeightKg, geometrySummary, lengthM, partStatus, profileText,
  type ColumnDef, type Lookups, type PartListRow, type SortState, type StatusTone, type TabId,
} from "./part-table-model";
import type { PartType } from "./types";

const n = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

// Sticky columns on the left need an opaque background, or the cells that scroll under them show through.
const ROW_BG = "bg-card group-hover:bg-muted";
const SELECTED_BG = "bg-[color-mix(in_srgb,var(--primary)_7%,var(--card))] group-hover:bg-[color-mix(in_srgb,var(--primary)_11%,var(--card))]";
const ACTIVE_BG = "bg-[color-mix(in_srgb,var(--primary)_13%,var(--card))]";

// left offsets of the sticky columns: checkbox 44px, then Item 64px, then Description
const CHECK_W = 44;
const ITEM_W = 64;
const STICKY_LEFT: Record<string, number> = { item: CHECK_W, description: CHECK_W + ITEM_W };

const TYPE_TONE: Record<PartType, string> = {
  PLATE: "bg-primary/10 text-primary",
  HOT_ROLLED: "bg-amber-500/10 text-amber-700",
  PIPE: "bg-teal-500/10 text-teal-700",
  CONE: "bg-violet-500/10 text-violet-700",
  ACCESSORY: "bg-slate-500/10 text-slate-700",
};

export const STATUS_TONE: Record<StatusTone, { chip: string; dot: string }> = {
  success: { chip: "bg-emerald-500/10 text-emerald-700", dot: "bg-emerald-500" },
  info: { chip: "bg-primary/10 text-primary", dot: "bg-primary" },
  warn: { chip: "bg-amber-500/10 text-amber-700", dot: "bg-amber-500" },
  danger: { chip: "bg-destructive/10 text-destructive", dot: "bg-destructive" },
  muted: { chip: "bg-muted text-muted-foreground", dot: "bg-muted-foreground/50" },
};

export function TypeChip({ row }: { row: PartListRow }) {
  const p = row.part;
  return (
    <span className={cn("inline-block rounded-md px-2 py-0.5 text-xs font-medium", TYPE_TONE[p.partType])}>
      {p.partType === "ACCESSORY" ? accessoryKind(p) : PART_TYPE_LABEL[p.partType]}
    </span>
  );
}

export function StatusChip({ row }: { row: PartListRow }) {
  const s = partStatus(row.part);
  const t = STATUS_TONE[s.tone];
  return (
    <span title={s.hint} className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", t.chip)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", t.dot)} /> {s.label}
    </span>
  );
}

/** A small label chip for the Assembly / Scope / Work Order columns ("—" when the part has none). */
export function GroupChip({ text, title }: { text: string | null; title?: string }) {
  if (!text) return <span className="text-muted-foreground/50">—</span>;
  return <span title={title ?? text} className="inline-block max-w-[9rem] truncate rounded bg-muted px-1.5 py-0.5 align-middle text-[11px] font-medium text-foreground">{text}</span>;
}

export const sideLabel = (s: string) => (s === "INTERNAL" ? "Internal" : s === "BOTH" ? "Both" : "External");

/** Assembly / scope / work-order labels of a part, as the chips show them. */
export function groupLabels(row: PartListRow, look: Lookups) {
  const p = row.part;
  const a = p.groupId ? look.asm.get(p.groupId) : undefined;
  const s = p.scopeId ? look.scope.get(p.scopeId) : undefined;
  const w = p.workOrderGroupId ? look.wo.get(p.workOrderGroupId) : undefined;
  return {
    assembly: p.groupId ? { text: a?.code ?? "?", title: `${a?.code ?? ""} — ${a?.name ?? ""}` } : null,
    scope: p.scopeId ? { text: s?.description ?? "?", title: s?.description } : null,
    workOrder: p.workOrderGroupId ? { text: w?.code ?? "?", title: `${w?.code ?? ""} — ${w?.name ?? ""}` } : null,
  };
}

function cellContent(colId: string, row: PartListRow, look: Lookups): React.ReactNode {
  const p = row.part;
  switch (colId) {
    case "item": return <span className="tabular-nums">{p.itemNo}</span>;
    case "description": return <span className="block max-w-[22rem] truncate font-medium text-foreground" title={p.description}>{p.description}</span>;
    case "type": return <TypeChip row={row} />;
    case "geometry": return <span className="text-xs text-muted-foreground" title={geometrySummary(p)}>{p.partType === "HOT_ROLLED" ? profileText(p) : geometrySummary(p)}</span>;
    case "material": return p.material ? <span>{p.material}</span> : <span className="text-muted-foreground/50">—</span>;
    case "side": return <span className="text-xs">{sideLabel(p.side)}</span>;
    case "qty": return <span className="tabular-nums">{p.qty}</span>;
    case "thickness": return <span className="tabular-nums">{p.thicknessMm ?? "—"}</span>;
    case "paint": return <span className="text-xs">{p.paintSides === 1 ? "1 side" : "2 sides"}</span>;
    case "totalArea": return <span className="tabular-nums">{n(p.totalArea).toFixed(3)}</span>;
    case "paintArea": return <span className="tabular-nums">{n(p.paintAreaSqm).toFixed(3)}</span>;
    case "weight": return <span className="font-medium tabular-nums text-primary">{n(p.weightKg).toFixed(1)}</span>;
    case "length": { const l = lengthM(p); return <span className="tabular-nums">{l === null ? "—" : l}</span>; }
    case "unit": return <span>{accessoryUnit(p)}</span>;
    case "unitWeight": { const w = accessoryUnitWeightKg(p); return <span className="tabular-nums">{w === null ? "—" : w}</span>; }
    case "assembly": case "scope": case "workOrder": {
      const g = groupLabels(row, look)[colId];
      return <GroupChip text={g?.text ?? null} title={g?.title} />;
    }
    case "status": return <StatusChip row={row} />;
    case "drawing": return <span title={row.drawingTitle} className="text-xs">{row.drawingNumber}</span>;
    case "posNo": return p.posNo ? <span>{p.posNo}</span> : <span className="text-muted-foreground/50">—</span>;
    case "remark": return p.remark ? <span className="block max-w-[16rem] truncate" title={p.remark}>{p.remark}</span> : <span className="text-muted-foreground/50">—</span>;
    default: return null;
  }
}

const alignClass = (a: ColumnDef["align"]) => (a === "right" ? "text-right" : a === "center" ? "text-center" : "text-left");

export function PartTable({
  tab, columns, rows, sort, onSort, selected, onToggleRow, onToggleAll, allSelected, activeId, onOpen, look, renderSlot, emptyText,
}: {
  tab: TabId;
  columns: ColumnDef[];
  /** the rows to draw (already filtered, sorted and cut to what is loaded) */
  rows: PartListRow[];
  sort: SortState;
  onSort: (colId: string) => void;
  selected: Set<string>;
  onToggleRow: (id: string, on: boolean) => void;
  /** header checkbox: every row of the table that matches the filters, not only the loaded ones */
  onToggleAll: (on: boolean) => void;
  allSelected: boolean | "indeterminate";
  /** the part whose details are open */
  activeId: string | null;
  onOpen: (row: PartListRow) => void;
  look: Lookups;
  /** the DXF and Actions cells (they need handlers that live above) */
  renderSlot: (colId: "dxf" | "actions", row: PartListRow) => React.ReactNode;
  emptyText: string;
}) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div data-tab={tab} className="max-h-[calc(100vh-14rem)] min-h-[10rem] overflow-auto rounded-lg border border-border">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th scope="col" style={{ left: 0, width: CHECK_W, minWidth: CHECK_W }} className="sticky top-0 z-30 border-b border-border bg-muted px-3 py-2.5">
              <Checkbox aria-label="Select all parts in this table" checked={allSelected} onCheckedChange={(v) => onToggleAll(v === true)} disabled={rows.length === 0} />
            </th>
            {columns.map((c) => {
              const left = STICKY_LEFT[c.id];
              const isActions = c.id === "actions";
              const sortedHere = sort?.col === c.id ? sort.dir : null;
              return (
                <th
                  key={c.id}
                  scope="col"
                  aria-sort={sortedHere ? (sortedHere === "asc" ? "ascending" : "descending") : undefined}
                  style={left !== undefined ? { left, ...(c.id === "item" ? { width: ITEM_W, minWidth: ITEM_W } : { minWidth: 260 }) } : undefined}
                  className={cn(
                    "sticky top-0 whitespace-nowrap border-b border-border bg-muted px-3 py-2.5 text-xs font-semibold text-muted-foreground",
                    alignClass(c.align),
                    left !== undefined ? "z-30" : "z-20",
                    c.id === "description" && "border-r",
                    isActions && "right-0 z-30 border-l",
                  )}
                >
                  {c.sortable ? (
                    <button type="button" onClick={() => onSort(c.id)} title={`Sort by ${c.label}`} className={cn("inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", c.align === "right" && "flex-row-reverse")}>
                      {c.label}
                      {sortedHere === "asc" ? <ArrowUp className="h-3 w-3 text-primary" /> : sortedHere === "desc" ? <ArrowDown className="h-3 w-3 text-primary" /> : <ChevronsUpDown className="h-3 w-3 opacity-40" />}
                    </button>
                  ) : c.label}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length + 1} className="px-4 py-12 text-center text-sm text-muted-foreground">{emptyText}</td>
            </tr>
          )}
          {rows.map((row) => {
            const id = row.part.id;
            const isSel = selected.has(id);
            const isActive = activeId === id;
            const bg = isActive ? ACTIVE_BG : isSel ? SELECTED_BG : ROW_BG;
            return (
              <tr
                key={id}
                tabIndex={0}
                data-active={isActive || undefined}
                onClick={() => onOpen(row)}
                onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); onOpen(row); } }}
                className={cn("group cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", bg)}
                aria-label={`${row.part.description}, open details`}
              >
                <td onClick={stop} style={{ left: 0, width: CHECK_W, minWidth: CHECK_W }} className={cn("sticky z-10 border-b border-border/70 px-3 py-2.5", bg)}>
                  <Checkbox aria-label={`Select item ${row.part.itemNo}`} checked={isSel} onCheckedChange={(v) => onToggleRow(id, v === true)} />
                </td>
                {columns.map((c) => {
                  const left = STICKY_LEFT[c.id];
                  const isSlot = c.id === "dxf" || c.id === "actions";
                  return (
                    <td
                      key={c.id}
                      onClick={isSlot ? stop : undefined}
                      style={left !== undefined ? { left, ...(c.id === "item" ? { width: ITEM_W, minWidth: ITEM_W } : { minWidth: 260 }) } : undefined}
                      className={cn(
                        "whitespace-nowrap border-b border-border/70 px-3 py-2.5 align-middle",
                        alignClass(c.align),
                        left !== undefined && cn("sticky z-10", bg),
                        c.id === "description" && "border-r",
                        c.id === "actions" && cn("sticky right-0 z-10 border-l", bg),
                      )}
                    >
                      {isSlot ? renderSlot(c.id as "dxf" | "actions", row) : cellContent(c.id, row, look)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
