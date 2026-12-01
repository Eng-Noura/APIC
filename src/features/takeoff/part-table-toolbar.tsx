"use client";
import * as React from "react";
import { Columns3, ListFilter, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UNASSIGNED, activeFilterCount, emptyFilters, filtersActive, type PartFilters } from "./part-filters";
import { PART_TYPE_LABEL, type ColumnDef, type TabId } from "./part-table-model";
import type { GroupingsData } from "@/server/services/part-grouping.service";
import type { PartType } from "./types";

const TYPES_1D: PartType[] = ["HOT_ROLLED", "PIPE", "CONE"];

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className ?? "w-44 space-y-1"}>
      <label className="block text-xs text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

export function PartTableToolbar({
  tab, filters, onFilters, groupings, drawings, columns, visibleIds, onToggleColumn, onResetColumns, trailing,
}: {
  tab: TabId;
  filters: PartFilters;
  onFilters: (f: PartFilters) => void;
  groupings: GroupingsData | null;
  drawings: { id: string; drawingNumber: string; title: string }[];
  /** every column of this table (the Column settings list) */
  columns: ColumnDef[];
  visibleIds: Set<string>;
  onToggleColumn: (id: string, on: boolean) => void;
  onResetColumns: () => void;
  /** Import / Add Part */
  trailing?: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const count = activeFilterCount(filters);
  const set = (patch: Partial<PartFilters>) => onFilters({ ...filters, ...patch });
  const hasThickness = tab !== "ACC";
  const hasSide = tab !== "ACC";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search this table"
            placeholder="Search description, material, pos no…"
            className="pl-9 pr-8"
            value={filters.description}
            onChange={(e) => set({ description: e.target.value })}
          />
          {filters.description !== "" && (
            <button type="button" aria-label="Clear search" title="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground" onClick={() => set({ description: "" })}>
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <Button variant="outline" aria-expanded={open} onClick={() => setOpen((v) => !v)} title="Filter this table">
          <ListFilter className="h-4 w-4" /> Filters
          {count > 0 && <span className="ml-0.5 rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-5 text-primary-foreground">{count}</span>}
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" title="Choose which columns this table shows"><Columns3 className="h-4 w-4" /> Column settings</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-[70vh] w-64 overflow-y-auto">
            <DropdownMenuLabel>Columns shown in this table</DropdownMenuLabel>
            {columns.map((c) => (
              <DropdownMenuCheckboxItem
                key={c.id}
                checked={c.locked || visibleIds.has(c.id)}
                disabled={c.locked}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={(v) => onToggleColumn(c.id, v === true)}
              >
                {c.label}
              </DropdownMenuCheckboxItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onResetColumns}>Reset to default columns</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {trailing && <div className="ml-auto flex flex-wrap items-center gap-2">{trailing}</div>}
      </div>

      {open && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-muted/30 p-3">
          {tab === "1D" && (
            <Field label="Type" className="w-36 space-y-1">
              <Select value={filters.type} onValueChange={(v) => set({ type: v as PartFilters["type"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All types</SelectItem>
                  {TYPES_1D.map((t) => <SelectItem key={t} value={t}>{PART_TYPE_LABEL[t]}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          )}
          {hasThickness && (
            <Field label="Thk (mm)" className="w-28 space-y-1">
              <Input type="number" step="any" placeholder="Any" value={filters.thickness} onChange={(e) => set({ thickness: e.target.value })} />
            </Field>
          )}
          {hasSide && (
            <Field label="Side" className="w-36 space-y-1">
              <Select value={filters.side} onValueChange={(v) => set({ side: v as PartFilters["side"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All sides</SelectItem>
                  <SelectItem value="EXTERNAL">External</SelectItem>
                  <SelectItem value="INTERNAL">Internal</SelectItem>
                  <SelectItem value="BOTH">Both</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}
          {drawings.length > 1 && (
            <Field label="Drawing">
              <Select value={filters.drawing} onValueChange={(v) => set({ drawing: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All drawings</SelectItem>
                  {drawings.map((d) => <SelectItem key={d.id} value={d.id}>{d.drawingNumber} — {d.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          )}
          {groupings && (
            <>
              <Field label="Assembly">
                <Select value={filters.assembly} onValueChange={(v) => set({ assembly: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All assemblies</SelectItem>
                    <SelectItem value={UNASSIGNED}>No assembly</SelectItem>
                    {groupings.assemblies.map((a) => <SelectItem key={a.id} value={a.id}>{a.code}{a.name ? ` — ${a.name}` : ""}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Scope">
                <Select value={filters.scope} onValueChange={(v) => set({ scope: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All scopes</SelectItem>
                    <SelectItem value={UNASSIGNED}>No scope</SelectItem>
                    {groupings.scopes.map((sc) => <SelectItem key={sc.id} value={sc.id}>{sc.description}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Work order">
                <Select value={filters.workOrder} onValueChange={(v) => set({ workOrder: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All work orders</SelectItem>
                    <SelectItem value={UNASSIGNED}>No work order</SelectItem>
                    {groupings.workOrders.map((w) => <SelectItem key={w.id} value={w.id}>{w.code}{w.name ? ` — ${w.name}` : ""}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            </>
          )}
          {filtersActive(filters) && (
            <Button size="sm" variant="ghost" onClick={() => onFilters(emptyFilters)}>
              <X className="h-3.5 w-3.5" /> Clear all
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
