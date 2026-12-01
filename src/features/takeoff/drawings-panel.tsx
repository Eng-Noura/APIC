"use client";
import * as React from "react";
import { ChevronDown, ChevronRight, Layers, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TakeoffDrawingRow } from "./types";

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const fmt = (v: number, d = 2) => v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });

/**
 * The project's drawings with their own totals (area, paint area, weight, scrap, and the weight against the drawing).
 * The Part List tables mix the parts of every drawing, so this is where each drawing is still seen — and deleted — as a whole.
 */
export function DrawingsPanel({ drawings, canDelete, onDelete }: { drawings: TakeoffDrawingRow[]; canDelete: boolean; onDelete: (d: TakeoffDrawingRow) => void }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div id="part-list-drawings" className="overflow-hidden rounded-xl border border-border bg-card">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 border-b border-border bg-muted/20 px-4 py-2 text-left">
        <span className="flex items-center gap-2 text-sm font-semibold">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          <Layers className="h-4 w-4 text-muted-foreground" /> Drawings
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums">{drawings.length}</span>
        </span>
        <span className="text-xs text-muted-foreground">Totals per drawing, weight against the drawing</span>
      </button>
      {open && (
        <ul className="divide-y divide-border">
          {drawings.map((d) => {
            const area = d.parts.reduce((s, p) => s + num(p.totalArea), 0);
            const paint = d.parts.reduce((s, p) => s + num(p.paintAreaSqm), 0);
            const weight = d.parts.reduce((s, p) => s + num(p.weightKg), 0);
            const scrapRows = d.parts.filter((p) => typeof p.scrapKg === "number");
            const scrap = scrapRows.length > 0 ? scrapRows.reduce((s, p) => s + num(p.scrapKg), 0) : null;
            const variance = d.weightFromDwg != null ? weight - d.weightFromDwg : null;
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{d.drawingNumber} — {d.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.parts.length} part{d.parts.length === 1 ? "" : "s"}
                    {"  ·  "}Total Area: <span className="font-medium text-foreground">{fmt(area, 3)} m²</span>
                    {"  ·  "}Paint Area: <span className="font-medium text-foreground">{fmt(paint, 3)} m²</span>
                    {"  ·  "}Total Weight: <span className="font-medium text-foreground">{fmt(weight, 1)} kg</span>
                    {scrap !== null && <>{"  ·  "}Scrap: <span className="font-medium text-amber-600">{fmt(scrap, 1)} kg</span></>}
                    {variance !== null && (
                      <>{"  ·  "}vs. Drawing: <span className={variance === 0 ? "text-foreground" : variance > 0 ? "text-destructive" : "text-emerald-600"}>{variance > 0 ? "+" : ""}{fmt(variance, 1)} kg</span></>
                    )}
                  </p>
                </div>
                {/* the drawings that hold the nests' parts (NESTING / NESTING-1D) are not deleted as a whole: remove parts one by one */}
                {canDelete && !d.parts.some((p) => p.nestKind) && (
                  <Button size="icon" variant="ghost" onClick={() => onDelete(d)} title={`Delete drawing ${d.drawingNumber}`} aria-label={`Delete drawing ${d.drawingNumber}`}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
