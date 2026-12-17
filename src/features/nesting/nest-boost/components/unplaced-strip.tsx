"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, Check, Search } from "lucide-react";
import {
snText,type Group
} from "../engine";
import { StripThumb } from "./part-thumbs";

export type UnFilter = { q: string; mat: string; th: string; part: string; follow: boolean };

export const EMPTY_UNFILTER: UnFilter = { q: "", mat: "", th: "", part: "", follow: false };

/**
 * TruTops-style "parts not nested yet" strip: one card per part (name, picture, "left of total"),
 * horizontally scrollable, with a search box, part / material / thickness filters and sorting. Press a card and drag it onto the sheet.
 */
export function UnplacedStrip({
  items, running, onHold, filter, onFilter, activeSheet,
}: {
  items: { g: Group; n: number }[];
  running: boolean;
  onHold: (g: Group, e: React.PointerEvent) => void;
  filter: UnFilter;
  onFilter: (f: UnFilter) => void;
  /** The sheet that is open (page) or full screen: "Follow sheet" shows only the parts that can go on it. */
  activeSheet?: { material: string; th: number } | null;
}) {
  const [sortBy, setSortBy] = React.useState<"name" | "left" | "size">("name");
  const [asc, setAsc] = React.useState(true);
  const set = (patch: Partial<UnFilter>) => onFilter({ ...filter, ...patch });
  // options come from what is still to place (a value that is gone simply stops filtering)
  const matOpts = [...new Set(items.map((x) => x.g.material || ""))].sort((a, b) => a.localeCompare(b));
  const thOpts = [...new Set(items.map((x) => x.g.th || 0))].sort((a, b) => a - b);
  const partOpts = [...new Set(items.map((x) => x.g.name))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const follow = filter.follow && !!activeSheet;
  const eMat = follow ? (activeSheet!.material || "__none__") : filter.mat === "__none__" ? (matOpts.includes("") ? "__none__" : "") : matOpts.includes(filter.mat) ? filter.mat : "";
  const eTh = follow ? String(activeSheet!.th || 0) : thOpts.some((t) => String(t) === filter.th) ? filter.th : "";
  const ePart = partOpts.includes(filter.part) ? filter.part : "";
  const filtersOn = !!(filter.q.trim() || eMat || eTh || ePart);
  const list = React.useMemo(() => {
    const needle = filter.q.trim().toLowerCase();
    const f = items.filter(
      ({ g }) =>
        (!needle || `${g.name} #${snText(g)}`.toLowerCase().includes(needle)) &&
        (!eMat || (eMat === "__none__" ? !g.material : g.material === eMat)) &&
        (!eTh || String(g.th || 0) === eTh) &&
        (!ePart || g.name === ePart),
    );
    const dir = asc ? 1 : -1;
    return [...f].sort((a, b) => {
      if (sortBy === "left") return (a.n - b.n) * dir || a.g.sn - b.g.sn;
      if (sortBy === "size") return (a.g.area - b.g.area) * dir || a.g.sn - b.g.sn;
      return a.g.name.localeCompare(b.g.name, undefined, { numeric: true, sensitivity: "base" }) * dir || a.g.sn - b.g.sn;
    });
  }, [items, filter.q, eMat, eTh, ePart, sortBy, asc]);
  const total = items.reduce((t, x) => t + x.n, 0);
  const shown = list.reduce((t, x) => t + x.n, 0);
  const selCls = "h-7 max-w-[11rem] rounded-md border border-input bg-card px-1 text-xs text-foreground disabled:opacity-60";

  return (
    <div className="mb-2 shrink-0 overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-2 py-1.5 text-xs">
        <span className="font-semibold">Parts not nested yet</span>
        <span className="tabular-nums text-muted-foreground">
          {filtersOn ? `${list.length} of ${items.length} parts · ${shown} of ${total} pcs` : `${items.length} parts · ${total} pcs`}
        </span>
        <div className="relative ml-2">
          <Search className="pointer-events-none absolute left-1.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={filter.q} onChange={(e) => set({ q: e.target.value })} placeholder="Search part"
            className="h-7 w-36 rounded-md border border-input bg-card pl-6 pr-6 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {filter.q && (
            <button type="button" onClick={() => set({ q: "" })} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" title="Clear search">×</button>
          )}
        </div>
        <label className="flex items-center gap-1 text-muted-foreground">
          Part
          <select value={ePart} onChange={(e) => set({ part: e.target.value })} className={selCls}>
            <option value="">All parts</option>
            {partOpts.map((n) => (
              <option key={n} value={n}>{n} ({items.filter((x) => x.g.name === n).length})</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1 text-muted-foreground">
          Material
          <select value={eMat} disabled={follow} onChange={(e) => set({ mat: e.target.value })} className={selCls}>
            <option value="">All materials</option>
            {matOpts.map((m) => (
              <option key={m || "__none__"} value={m || "__none__"}>{m || "— none —"} ({items.filter((x) => (x.g.material || "") === m).length})</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1 text-muted-foreground">
          Thickness
          <select value={eTh} disabled={follow} onChange={(e) => set({ th: e.target.value })} className={selCls}>
            <option value="">All thicknesses</option>
            {thOpts.map((t) => (
              <option key={t} value={String(t)}>{t ? `${t} mm` : "Unknown (?)"} ({items.filter((x) => (x.g.th || 0) === t).length})</option>
            ))}
          </select>
        </label>
        {activeSheet && (
          <button
            type="button" onClick={() => set({ follow: !filter.follow })}
            className={`flex h-7 items-center gap-1 rounded-md border px-2 text-xs ${filter.follow ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-muted"}`}
            title="Show only the parts of the same material and thickness as the sheet that is open — it follows when you change sheet"
          >
            {filter.follow ? <Check className="h-3.5 w-3.5" /> : null} Follow sheet
          </button>
        )}
        {filtersOn && !follow && (
          <button type="button" onClick={() => onFilter({ ...EMPTY_UNFILTER, follow: filter.follow })} className="h-7 rounded-md border border-input bg-card px-2 text-xs hover:bg-muted">
            Clear filters
          </button>
        )}
        <label className="flex items-center gap-1 text-muted-foreground">
          Sort by
          <select
            value={sortBy} onChange={(e) => setSortBy(e.target.value as "name" | "left" | "size")}
            className="h-7 rounded-md border border-input bg-card px-1 text-xs text-foreground"
          >
            <option value="name">Name</option>
            <option value="left">Qty left</option>
            <option value="size">Size</option>
          </select>
        </label>
        <button
          type="button" onClick={() => setAsc((v) => !v)}
          className="flex h-7 items-center gap-1 rounded-md border border-input bg-card px-2 text-xs hover:bg-muted"
          title="Toggle ascending / descending"
        >
          {asc ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />} {asc ? "Ascending" : "Descending"}
        </button>
        <span className="ml-auto text-muted-foreground">Press a part, drag it onto the sheet and release (or click, then click on the sheet)</span>
      </div>
      <div className="flex gap-0 overflow-x-auto overflow-y-hidden [scrollbar-gutter:stable]">
        {list.length === 0 && (
          <div className="p-3 text-xs text-muted-foreground">
            {filtersOn ? "No part matches the filters." : "Nothing left to place."}
          </div>
        )}
        {list.map(({ g, n }) => (
          <button
            key={g.id}
            type="button"
            disabled={running}
            onPointerDown={(e) => onHold(g, e)}
            title={`Part #${snText(g)} ${g.name} — ${g.material || "no material"} • ${g.th ? `${g.th} mm` : "thickness ?"} — ${n} of ${g.qty} left to nest`}
            style={{ touchAction: "none" }}
            className="flex w-[128px] shrink-0 cursor-grab select-none flex-col items-stretch gap-0.5 border-r border-border px-2 pb-1.5 pt-1 text-left hover:bg-primary/10 active:cursor-grabbing disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="truncate text-xs font-semibold">#{snText(g)} {g.name}</span>
            <span className="truncate text-[10px] font-medium text-primary/80">
              {g.material || "no material"} · {g.th ? `${g.th} mm` : "? mm"}
            </span>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              <span className="font-semibold text-primary">{n}</span> of {g.qty} left
            </span>
            <span className="mt-0.5 flex h-[76px] items-center justify-center rounded border border-border/60 bg-muted/30">
              <StripThumb g={g} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
